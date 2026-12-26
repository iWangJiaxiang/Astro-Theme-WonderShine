import UIKit
import XCTest

final class ConnectionTests: XCTestCase {
    @MainActor
    func testSystemKeyboardLeavesRepositoryFieldVisible() throws {
        let app = XCUIApplication(bundleIdentifier: "wang.jiaxiang.wondershine-studio")
        // Launch under XCTest after the simulator has applied the selected text size.
        app.launchArguments = ["-AppleLanguages", "(zh-Hans,en)"]
        app.launch()
        defer { app.terminate() }
        let webView = app.webViews.firstMatch
        let field = webView.textFields.firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 30))
        XCTAssertEqual(field.label, "仓库地址")
        // WebKit exposes the localized role name for the unnamed <main> landmark.
        let main = webView.descendants(matching: .other).matching(identifier: "主要").firstMatch
        guard main.exists else {
            XCTFail("Missing the main landmark in the Chinese connection screen")
            return
        }
        // WebKit can report its entire accessibility tree at 1/deviceScale on
        // the simulator. UIKit keyboard coordinates are always in screen points.
        func screenFrame(_ element: XCUIElement) -> CGRect {
            let viewport = webView.frame
            let screen = app.frame
            let scale = UIScreen.main.scale
            guard abs(viewport.width * scale - screen.width) < 1,
                  abs(viewport.height * scale - screen.height) < 1 else { return element.frame }
            return element.frame.applying(CGAffineTransform(scaleX: scale, y: scale))
        }
        let safeTop = screenFrame(main).minY
        XCTAssertGreaterThan(safeTop, app.frame.minY)
        let initial = screenFrame(field)
        print("Studio app \(app.frame), web view \(app.webViews.firstMatch.frame), field \(initial)")
        let label = app.webViews.staticTexts[field.label].firstMatch
        XCTAssertTrue(label.exists)
        let metrics = XCTAttachment(string: String(Double(screenFrame(label).height)))
        metrics.name = "repository-label-height"
        metrics.lifetime = .keepAlways
        add(metrics)
        for _ in 0..<4 where !field.isHittable { app.swipeUp() }
        XCTAssertTrue(field.isHittable)
        XCTAssertLessThanOrEqual(screenFrame(field).width, app.frame.width)
        let target = screenFrame(field)
        let offset = CGVector(dx: target.midX - app.frame.minX, dy: target.midY - app.frame.minY)
        app.coordinate(withNormalizedOffset: .zero).withOffset(offset).tap()
        let keyboard = app.keyboards.firstMatch
        guard keyboard.keys.firstMatch.waitForExistence(timeout: 20) else {
            XCTFail("System keyboard did not present input keys for the repository field: \(keyboard.debugDescription)")
            return
        }
        // On a cold simulator the keyboard can appear well before WebKit
        // commits the input. Wait for the full URL without sending it twice.
        let repositoryURL = "https://fixture.invalid/blog.git"
        field.typeText(repositoryURL)
        let committed = XCTNSPredicateExpectation(
            predicate: NSPredicate(format: "value == %@", repositoryURL),
            object: field
        )
        guard XCTWaiter.wait(for: [committed], timeout: 120) == .completed else {
            XCTFail("Repository field did not reach \(repositoryURL). Actual value: \(String(describing: field.value))")
            return
        }
        let edited = screenFrame(field)
        let evidence = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        evidence.name = "connection-keyboard"
        evidence.lifetime = .keepAlways
        add(evidence)
        print("Studio field before \(initial), after \(edited), keyboard \(keyboard.frame), app \(app.frame)")
        XCTAssertGreaterThanOrEqual(screenFrame(main).minY, safeTop - 1)
        XCTAssertGreaterThanOrEqual(edited.minY, safeTop)
        XCTAssertLessThanOrEqual(edited.maxY, keyboard.frame.minY + 1)

        // Select text in the focused WebKit field to expose the system edit menu.
        // The simulator has a text clipboard so Paste is available without reading it.
        let selection = CGVector(dx: edited.midX - app.frame.minX, dy: edited.midY - app.frame.minY)
        let selectionPoint = app.coordinate(withNormalizedOffset: .zero).withOffset(selection)
        selectionPoint.doubleTap()
        let paste = app.descendants(matching: .any).matching(NSPredicate(format: "label == %@", "粘贴")).firstMatch
        var localizedMenu = paste.waitForExistence(timeout: 10)
        // Cold WebKit can select the word without presenting the edit menu.
        // Tap the selection once, but leave an already visible menu untouched.
        if !localizedMenu, !app.menus.firstMatch.exists, !app.menuItems.firstMatch.exists,
           field.value as? String == repositoryURL, field.isHittable, keyboard.keys.firstMatch.exists {
            print("No edit menu after selection. Tapping the selected word once.")
            selectionPoint.tap()
            localizedMenu = paste.waitForExistence(timeout: 10)
        }
        let menu = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        menu.name = "connection-edit-menu-zh-Hans"
        menu.lifetime = .keepAlways
        add(menu)
        XCTAssertTrue(localizedMenu, "Expected the Chinese Paste action in the iOS edit menu")
    }
}
