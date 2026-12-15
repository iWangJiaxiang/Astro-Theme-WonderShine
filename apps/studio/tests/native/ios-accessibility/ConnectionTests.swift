import UIKit
import XCTest

final class ConnectionTests: XCTestCase {
    @MainActor
    func testSystemKeyboardLeavesRepositoryFieldVisible() throws {
        let app = XCUIApplication(bundleIdentifier: "wang.jiaxiang.wondershine-studio")
        // Launch under XCTest after the simulator has applied the selected text size.
        app.launch()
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
        let target = screenFrame(field)
        let offset = CGVector(dx: target.midX - app.frame.minX, dy: target.midY - app.frame.minY)
        app.coordinate(withNormalizedOffset: .zero).withOffset(offset).tap()
        let keyboard = app.keyboards.firstMatch
        guard keyboard.keys.firstMatch.waitForExistence(timeout: 20) else {
            XCTFail("System keyboard did not present input keys for the repository field: \(keyboard.debugDescription)")
            return
        }
        // The first simulator keyboard can drop the end of a long synthetic
        // event. Wait for WebKit to commit each part before sending the next.
        var expectedURL = ""
        for part in ["https://", "fixture.invalid", "/blog", ".git"] {
            field.typeText(part)
            expectedURL += part
            let committed = XCTNSPredicateExpectation(
                predicate: NSPredicate(format: "value == %@", expectedURL),
                object: field
            )
            guard XCTWaiter.wait(for: [committed], timeout: 10) == .completed else {
                XCTFail("Repository field did not reach \(expectedURL). Actual value: \(String(describing: field.value))")
                return
            }
        }
        XCTAssertEqual(field.value as? String, "https://fixture.invalid/blog.git")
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
