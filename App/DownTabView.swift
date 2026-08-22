import Combine
import ConvexMobile
import CoreLocation
import MapKit
import SwiftUI
import UIKit

/// DOWN tab: full-bleed MapKit, SwitchSlab toggle, square chips.
///
/// Camera: when-in-use one-shot centers on you even if not Down. Exact coordinates
/// stay in memory for the camera; they are not written or sent. Chip only while Down.
/// Presence: `setDown` only after a client-side geohash (length 6, neighborhood).
/// If Down with no location, `DOWN · NO LOCATION` and we do not call `setDown`.
/// `setUp` deletes presence.
struct DownTabView: View {
    @Environment(SessionController.self) private var session
    @State private var position: MapCameraPosition = .automatic
    @State private var didCenter = false

    var body: some View {
        @Bindable var controller = DownController.shared
        GeometryReader { geo in
            ZStack(alignment: .top) {
                Signal.ink
                map(controller)
                TimelineView(.periodic(from: .now, by: 15)) { context in
                    VStack(spacing: 0) {
                        (controller.isDown ? Signal.lime : Signal.ink)
                            .frame(height: geo.safeAreaInsets.top)
                            .animation(Signal.Motion.easeOut, value: controller.isDown)
                        SwitchSlab(
                            isOn: $controller.isDown,
                            ttl: controller.ttlText(now: context.date),
                            hasLocation: controller.lastGeohash != nil
                        )
                        if let error = controller.error, !error.isEmpty {
                            Text(error)
                                .signalStyle(.body)
                                .foregroundStyle(Signal.ink)
                                .padding(Signal.Space.pad)
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .background(Signal.paper)
                                .clipShape(Rectangle())
                        }
                        if controller.showsEmpty {
                            Text("nobody's down. that's fine.")
                                .signalStyle(.body)
                                .foregroundStyle(Signal.ink)
                                .padding(Signal.Space.pad)
                                .frame(
                                    maxWidth: .infinity,
                                    minHeight: Signal.Space.blockH,
                                    alignment: .leading
                                )
                                .background(Signal.paper)
                                .clipShape(Rectangle())
                        }
                        if let selected = controller.selected {
                            callout(selected, now: context.date)
                        }
                        Spacer(minLength: 0)
                    }
                }
            }
            .ignoresSafeArea(edges: .top)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .clipShape(Rectangle())
        .task {
            controller.start(
                client: session.client,
                youName: session.me?.displayName ?? "you"
            )
            centerIfNeeded(controller.youCoordinate)
        }
        .onChange(of: controller.isDown) { _, _ in
            Task { await controller.downToggled() }
        }
        .onChange(of: controller.youCoordinate?.latitude) { _, _ in
            centerIfNeeded(controller.youCoordinate)
        }
    }

    @MapContentBuilder
    private func annotations(_ controller: DownController) -> some MapContent {
        ForEach(controller.chips) { chip in
            Annotation("", coordinate: chip.coordinate, anchor: .center) {
                Button {
                    controller.select(chip)
                } label: {
                    MapChip(kind: chip.kind, initial: chip.name)
                }
                .buttonStyle(SignalRawButtonStyle())
            }
            .annotationTitles(.hidden)
            .annotationSubtitles(.hidden)
        }
    }

    private func map(_ controller: DownController) -> some View {
        Map(position: $position, interactionModes: [.pan, .zoom, .rotate]) {
            annotations(controller)
        }
        .mapStyle(.standard(pointsOfInterest: .excludingAll, showsTraffic: false))
        .mapControlVisibility(.hidden)
        .mapFeatureSelectionDisabled { _ in true }
        .clipShape(Rectangle())
    }

    private func callout(_ selected: DownChip, now: Date) -> some View {
        Button {
            DownController.shared.selected = nil
        } label: {
            VStack(alignment: .leading, spacing: 4) {
                Text("DOWN")
                    .signalStyle(.label)
                    .foregroundStyle(Signal.ink)
                Text(selected.name)
                    .signalStyle(.title)
                    .foregroundStyle(Signal.ink)
                Text(DownController.relativePing(selected.pingAt, now: now))
                    .signalStyle(.meta)
                    .foregroundStyle(Signal.mute)
            }
            .padding(Signal.Space.pad)
            .frame(
                maxWidth: .infinity,
                minHeight: Signal.Space.blockH2,
                alignment: .topLeading
            )
            .background(Signal.paper)
            .clipShape(Rectangle())
            .contentShape(Rectangle())
        }
        .buttonStyle(SignalRawButtonStyle())
        .accessibilityLabel("\(selected.name), down")
    }

    private func centerIfNeeded(_ coordinate: CLLocationCoordinate2D?) {
        guard let coordinate, CLLocationCoordinate2DIsValid(coordinate), !didCenter else { return }
        didCenter = true
        var transaction = Transaction()
        transaction.animation = nil
        withTransaction(transaction) {
            position = .region(
                MKCoordinateRegion(
                    center: coordinate,
                    span: MKCoordinateSpan(latitudeDelta: 0.08, longitudeDelta: 0.08)
                )
            )
        }
    }
}

// MARK: - Controller

@MainActor
@Observable
final class DownController {
    static let shared = DownController()

    var isDown = false
    var lastGeohash: String?
    var youCoordinate: CLLocationCoordinate2D?
    var youName = "you"
    var friends: [DownFriend] = []
    var selected: DownChip?
    var error: String?
    var expiresAt: Date?
    var lastPingAt: Date?

    @ObservationIgnored
    private var client: ConvexClient?
    @ObservationIgnored
    private var bag = Set<AnyCancellable>()
    @ObservationIgnored
    private var refreshTask: Task<Void, Never>?
    @ObservationIgnored
    private var lifecycleBag = Set<AnyCancellable>()
    @ObservationIgnored
    private let locator = DownLocator()
    @ObservationIgnored
    private var started = false
    private init() {
        locator.onCoordinate = { [weak self] lat, lon in
            self?.received(latitude: lat, longitude: lon)
        }
        locator.onAuthorized = { [weak self] authorized in
            self?.authorizationChanged(authorized)
        }
    }

    var chips: [DownChip] {
        let now = Date()
        var out: [DownChip] = []
        if isDown, let hash = lastGeohash, let coordinate = NeighborhoodGeohash.decodeCenter(hash) {
            out.append(
                DownChip(
                    id: "you",
                    kind: .you,
                    name: youName,
                    coordinate: coordinate,
                    pingAt: lastPingAt ?? now
                )
            )
        }
        for friend in friends where friend.isFresh {
            guard let coordinate = NeighborhoodGeohash.decodeCenter(friend.geohash) else {
                continue
            }
            out.append(
                DownChip(
                    id: friend.userId,
                    kind: .friend,
                    name: friend.displayName,
                    coordinate: coordinate,
                    pingAt: friend.pingDate
                )
            )
        }
        return out
    }

    var showsEmpty: Bool {
        !isDown && friends.filter(\.isFresh).isEmpty
    }

    func start(client: ConvexClient, youName: String) {
        self.client = client
        self.youName = youName
        subscribe(client)
        if !started {
            started = true
            observeLifecycle()
            observeAuth(client)
        }
        locator.requestWhenInUse()
        guard locator.isAuthorized else {
            return
        }
        if isDown {
            locator.start()
        } else {
            locator.requestOneShot()
        }
    }

    func downToggled() async {
        if isDown {
            await goDown()
        } else {
            await goUp()
        }
    }

    func select(_ chip: DownChip) {
        if selected?.id == chip.id {
            selected = nil
        } else {
            selected = chip
        }
    }

    func ttlText(now: Date) -> String? {
        guard isDown, let expiresAt else {
            return nil
        }
        let remaining = expiresAt.timeIntervalSince(now)
        if remaining <= 0 {
            return "0 min"
        }
        let mins = max(1, Int(ceil(remaining / 60)))
        return "\(mins) min"
    }

    static func relativePing(_ date: Date, now: Date) -> String {
        let seconds = now.timeIntervalSince(date)
        if seconds < 45 {
            return "just now"
        }
        let mins = Int(seconds / 60)
        if mins < 60 {
            return "\(max(mins, 1)) min ago"
        }
        let hours = mins / 60
        if hours < 24 {
            return "\(hours)h ago"
        }
        return "\(hours / 24)d ago"
    }

    private func goDown() async {
        error = nil
        expiresAt = Date().addingTimeInterval(45 * 60)
        if locator.isDenied {
            lastGeohash = nil
            stopRefresh()
            locator.stop()
            return
        }
        locator.requestWhenInUse()
        if locator.isAuthorized {
            locator.start()
            startRefresh()
            if let you = youCoordinate, CLLocationCoordinate2DIsValid(you) {
                let hash = NeighborhoodGeohash.encode(
                    latitude: you.latitude,
                    longitude: you.longitude
                )
                lastGeohash = hash
                await setDown(geohash: hash)
            }
        }
    }

    private func goUp() async {
        error = nil
        locator.stop()
        stopRefresh()
        lastGeohash = nil
        lastPingAt = nil
        expiresAt = nil
        selected = nil
        if locator.isAuthorized {
            locator.requestOneShot()
        }
        do {
            try await client?.mutation("presence:setUp")
        } catch {
            self.error = "could not clear down."
        }
    }

    private func authorizationChanged(_ authorized: Bool) {
        if authorized {
            locator.requestOneShot()
        }
        guard isDown else {
            return
        }
        if authorized {
            locator.start()
            startRefresh()
        } else {
            locator.stop()
            lastGeohash = nil
        }
    }

    private func received(latitude: Double, longitude: Double) {
        let coordinate = CLLocationCoordinate2D(latitude: latitude, longitude: longitude)
        guard CLLocationCoordinate2DIsValid(coordinate) else {
            return
        }
        youCoordinate = coordinate
        guard isDown else {
            return
        }
        let hash = NeighborhoodGeohash.encode(latitude: latitude, longitude: longitude)
        let moved = hash != lastGeohash
        lastGeohash = hash
        if moved {
            Task { await setDown(geohash: hash) }
        }
    }

    private func setDown(geohash: String) async {
        guard isDown else {
            return
        }
        guard let client else {
            return
        }
        do {
            let result: SetDownResult = try await client.mutation(
                "presence:setDown",
                with: ["geohash": geohash]
            )
            expiresAt = Date(timeIntervalSince1970: result.expiresAt / 1000)
            lastPingAt = Date()
            error = nil
        } catch {
            self.error = "could not go down."
        }
    }

    private func startRefresh() {
        stopRefresh()
        refreshTask = Task { [weak self] in
            while let self, !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 90_000_000_000)
                guard !Task.isCancelled, self.isDown, let hash = self.lastGeohash else {
                    continue
                }
                await self.setDown(geohash: hash)
            }
        }
    }

    private func stopRefresh() {
        refreshTask?.cancel()
        refreshTask = nil
    }

    private func subscribe(_ client: ConvexClient) {
        bag.removeAll()
        client.subscribe(to: "presence:listDownFriends", yielding: [DownFriend].self)
            .receive(on: DispatchQueue.main)
            .sink(
                receiveCompletion: { _ in },
                receiveValue: { [weak self] friends in
                    guard let self else {
                        return
                    }
                    self.friends = friends
                    if let selected = self.selected,
                        selected.kind == .friend,
                        !friends.contains(where: { $0.userId == selected.id && $0.isFresh })
                    {
                        self.selected = nil
                    }
                }
            )
            .store(in: &bag)
    }

    private func observeLifecycle() {
        lifecycleBag.removeAll()
        NotificationCenter.default.publisher(for: UIApplication.willResignActiveNotification)
            .receive(on: DispatchQueue.main)
            .sink { [weak self] _ in
                self?.locator.stop()
            }
            .store(in: &lifecycleBag)
        NotificationCenter.default.publisher(for: UIApplication.didBecomeActiveNotification)
            .receive(on: DispatchQueue.main)
            .sink { [weak self] _ in
                guard let self, self.locator.isAuthorized else {
                    return
                }
                if self.isDown {
                    self.locator.start()
                    if let hash = self.lastGeohash {
                        Task { await self.setDown(geohash: hash) }
                    }
                } else {
                    self.locator.requestOneShot()
                }
            }
            .store(in: &lifecycleBag)
    }

    private func observeAuth(_ client: ConvexClient) {
        guard let authed = client as? ConvexClientWithAuth<ConvexAuthSession> else {
            return
        }
        authed.authState
            .receive(on: DispatchQueue.main)
            .sink { [weak self] state in
                guard let self else {
                    return
                }
                if case .unauthenticated = state {
                    Task { await self.goUpFromSignOut() }
                }
            }
            .store(in: &lifecycleBag)
    }

    private func goUpFromSignOut() async {
        if isDown {
            isDown = false
        }
        await goUp()
    }
}

// MARK: - Location (when-in-use only)

/// When-in-use locator. Never requests always. One-shot while not Down (camera).
/// Continuous updates only while Down. Does not persist `CLLocation`.
private final class DownLocator: NSObject, CLLocationManagerDelegate {
    var onCoordinate: ((Double, Double) -> Void)?
    var onAuthorized: ((Bool) -> Void)?

    private let manager = CLLocationManager()

    override init() {
        super.init()
        manager.delegate = self
        manager.desiredAccuracy = kCLLocationAccuracyKilometer
        manager.distanceFilter = 400
        manager.pausesLocationUpdatesAutomatically = true
    }

    var isAuthorized: Bool {
        switch manager.authorizationStatus {
        case .authorizedWhenInUse, .authorizedAlways:
            true
        default:
            false
        }
    }

    var isDenied: Bool {
        switch manager.authorizationStatus {
        case .denied, .restricted:
            true
        default:
            false
        }
    }

    func requestWhenInUse() {
        manager.requestWhenInUseAuthorization()
    }

    func requestOneShot() {
        manager.requestLocation()
    }

    func start() {
        manager.startUpdatingLocation()
    }

    func stop() {
        manager.stopUpdatingLocation()
    }

    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        let authorized: Bool
        switch manager.authorizationStatus {
        case .authorizedWhenInUse, .authorizedAlways:
            authorized = true
        default:
            authorized = false
        }
        Task { @MainActor in
            self.onAuthorized?(authorized)
        }
    }

    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let coordinate = locations.last?.coordinate else {
            return
        }
        let lat = coordinate.latitude
        let lon = coordinate.longitude
        Task { @MainActor in
            self.onCoordinate?(lat, lon)
        }
    }

    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        _ = error
    }
}

// MARK: - Models

struct DownFriend: Decodable, Identifiable {
    var id: String { userId }
    let userId: String
    let displayName: String
    let geohash: String
    let expiresAt: Double
    let updatedAt: Double

    var pingDate: Date {
        Date(timeIntervalSince1970: updatedAt / 1000)
    }

    var isFresh: Bool {
        Date(timeIntervalSince1970: expiresAt / 1000) > Date()
    }
}

struct DownChip: Identifiable {
    let id: String
    let kind: MapChip.Kind
    let name: String
    let coordinate: CLLocationCoordinate2D
    let pingAt: Date
}

private struct SetDownResult: Decodable {
    let expiresAt: Double
}

// MARK: - Geohash (length 6 ≈ neighborhood)

enum NeighborhoodGeohash {
    static let length = 6
    private static let alphabet = Array("0123456789bcdefghjkmnpqrstuvwxyz")

    static func encode(latitude: Double, longitude: Double, length: Int = length) -> String {
        var minLat = -90.0
        var maxLat = 90.0
        var minLon = -180.0
        var maxLon = 180.0
        var even = true
        var bit = 0
        var ch = 0
        var hash = ""
        hash.reserveCapacity(length)
        while hash.count < length {
            if even {
                let mid = (minLon + maxLon) / 2
                if longitude >= mid {
                    ch |= 1 << (4 - bit)
                    minLon = mid
                } else {
                    maxLon = mid
                }
            } else {
                let mid = (minLat + maxLat) / 2
                if latitude >= mid {
                    ch |= 1 << (4 - bit)
                    minLat = mid
                } else {
                    maxLat = mid
                }
            }
            even.toggle()
            if bit < 4 {
                bit += 1
            } else {
                hash.append(alphabet[ch])
                bit = 0
                ch = 0
            }
        }
        return hash
    }

    static func decodeCenter(_ hash: String) -> CLLocationCoordinate2D? {
        guard !hash.isEmpty else {
            return nil
        }
        var minLat = -90.0
        var maxLat = 90.0
        var minLon = -180.0
        var maxLon = 180.0
        var even = true
        for character in hash.lowercased() {
            guard let value = alphabet.firstIndex(of: character) else {
                return nil
            }
            for mask in [16, 8, 4, 2, 1] {
                if even {
                    let mid = (minLon + maxLon) / 2
                    if value & mask != 0 {
                        minLon = mid
                    } else {
                        maxLon = mid
                    }
                } else {
                    let mid = (minLat + maxLat) / 2
                    if value & mask != 0 {
                        minLat = mid
                    } else {
                        maxLat = mid
                    }
                }
                even.toggle()
            }
        }
        return CLLocationCoordinate2D(
            latitude: (minLat + maxLat) / 2,
            longitude: (minLon + maxLon) / 2
        )
    }
}
