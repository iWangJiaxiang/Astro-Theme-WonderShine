import XCTest

final class ConnectionTests: XCTestCase {
    func testSystemKeyboardLeavesRepositoryFieldVisible() throws {
        let app = XCUIApplication(bundleIdentifier: "wang.jiaxiang.wondershine-studio")
        app.launch()
        let field = app.webViews.textFields.firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 30))
        let main = app.webViews.descendants(matching: .other).matching(identifier: "main").firstMatch
        XCTAssertTrue(main.exists)
        let safeTop = main.frame.minY
        XCTAssertGreaterThan(safeTop, app.frame.minY)
        let initial = field.frame
        print("Studio app \(app.frame), web view \(app.webViews.firstMatch.frame), field \(initial)")
        let label = app.webViews.staticTexts[field.label].firstMatch
        XCTAssertTrue(label.exists)
        let metrics = XCTAttachment(string: String(Double(label.frame.height)))
        metrics.name = "repository-label-height"
        metrics.lifetime = .keepAlways
        add(metrics)
        let tree = XCTAttachment(string: app.webViews.firstMatch.debugDescription)
        tree.name = "connection-layout"
        tree.lifetime = .keepAlways
        add(tree)
        let start = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        start.name = "connection-start"
        start.lifetime = .keepAlways
        add(start)

        for _ in 0..<4 where !field.isHittable { app.swipeUp() }
        XCTAssertTrue(field.isHittable)
        XCTAssertLessThanOrEqual(field.frame.width, app.frame.width)
        field.tap()
        let keyboard = app.keyboards.firstMatch
        XCTAssertTrue(keyboard.waitForExistence(timeout: 10))
        field.typeText("https://fixture.invalid/blog.git")
        let typed = NSPredicate(format: "value == %@", "https://fixture.invalid/blog.git")
        let valueUpdated = XCTNSPredicateExpectation(predicate: typed, object: field)
        XCTAssertEqual(XCTWaiter.wait(for: [valueUpdated], timeout: 5), .completed)
        let edited = field.frame
        let evidence = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        evidence.name = "connection-keyboard"
        evidence.lifetime = .keepAlways
        add(evidence)
        print("Studio field before \(initial), after \(edited), keyboard \(keyboard.frame), app \(app.frame)")
        XCTAssertGreaterThanOrEqual(main.frame.minY, safeTop - 1)
        XCTAssertGreaterThanOrEqual(edited.minY, safeTop)
        XCTAssertLessThanOrEqual(edited.maxY, keyboard.frame.minY + 1)
    }
}
