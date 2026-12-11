import UIKit
import XCTest

final class ConnectionTests: XCTestCase {
    @MainActor
    func testSystemKeyboardLeavesRepositoryFieldVisible() throws {
        let app = XCUIApplication(bundleIdentifier: "wang.jiaxiang.wondershine-studio")
        // The launch check leaves Studio running. Activate it without a forced restart.
        app.activate()
        defer { app.terminate() }
        let webView = app.webViews.firstMatch
        let field = webView.textFields.firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 30))
        let main = app.webViews.descendants(matching: .other).matching(identifier: "main").firstMatch
        XCTAssertTrue(main.exists)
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
        let fieldWidth = screenFrame(field).width
        let labelHeight = screenFrame(label).height
        for scale: CGFloat in [2.0, 0.5] {
            webView.pinch(withScale: scale, velocity: scale > 1 ? 1.5 : -1.5)
            XCTAssertEqual(screenFrame(field).width, fieldWidth, accuracy: 1, "Pinch changed the field width")
            XCTAssertEqual(screenFrame(label).height, labelHeight, accuracy: 1, "Pinch changed the text size")
            print("iOS pinch \(scale), field width \(screenFrame(field).width), label height \(screenFrame(label).height)")
        }
        let target = screenFrame(field)
        let offset = CGVector(dx: target.midX - app.frame.minX, dy: target.midY - app.frame.minY)
        app.coordinate(withNormalizedOffset: .zero).withOffset(offset).tap()
        let keyboard = app.keyboards.firstMatch
        guard keyboard.keys.firstMatch.waitForExistence(timeout: 20) else {
            XCTFail("System keyboard did not present input keys for the repository field: \(keyboard.debugDescription)")
            return
        }
        field.typeText("https://fixture.invalid/blog.git")
        let typed = NSPredicate { _, _ in
            webView.textFields.firstMatch.value as? String == "https://fixture.invalid/blog.git"
        }
        let valueUpdated = XCTNSPredicateExpectation(predicate: typed, object: nil)
        XCTAssertEqual(XCTWaiter.wait(for: [valueUpdated], timeout: 10), .completed, "Repository field value: \(String(describing: field.value))")
        let edited = screenFrame(field)
        let evidence = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        evidence.name = "connection-keyboard"
        evidence.lifetime = .keepAlways
        add(evidence)
        print("Studio field before \(initial), after \(edited), keyboard \(keyboard.frame), app \(app.frame)")
        XCTAssertGreaterThanOrEqual(screenFrame(main).minY, safeTop - 1)
        XCTAssertGreaterThanOrEqual(edited.minY, safeTop)
        XCTAssertLessThanOrEqual(edited.maxY, keyboard.frame.minY + 1)
    }
}
