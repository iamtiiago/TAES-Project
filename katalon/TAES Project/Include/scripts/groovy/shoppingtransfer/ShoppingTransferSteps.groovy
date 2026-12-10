package shoppingtransfer

import com.kms.katalon.core.testobject.ConditionType
import com.kms.katalon.core.testobject.SelectorMethod
import com.kms.katalon.core.testobject.TestObject
import com.kms.katalon.core.webui.keyword.WebUiBuiltInKeywords as WebUI
import io.cucumber.java.en.Then
import io.cucumber.java.en.When

class ShoppingTransferSteps {
    private static TestObject css(String selector) {
        TestObject target = new TestObject(selector)
        target.setSelectorMethod(SelectorMethod.CSS)
        target.setSelectorValue(SelectorMethod.CSS, selector)
        return target
    }

    private static TestObject xpath(String expression) {
        TestObject target = new TestObject(expression)
        target.addProperty('xpath', ConditionType.EQUALS, expression)
        return target
    }

    private static String field(String product, String name) {
        return '//fieldset[legend[normalize-space()="' + product + '"]]//*[starts-with(@name,"' + name + '-")]'
    }

    @When('abro a transferência dos produtos comprados')
    void startTransfer() {
        TestObject button = css('.shopping-list-bulk-transfer')
        assert WebUI.waitForElementClickable(button, 10)
        WebUI.click(button)
        assert WebUI.waitForElementVisible(css('#transfer-title'), 10)
    }

    @Then('a transferência apresenta {int} produtos')
    void verifyTransferCount(int count) {
        def result = WebUI.executeJavaScript(
            'return document.querySelectorAll(".shopping-list-transfer-product").length', []
        )
        assert result == count
    }

    @Then('a transferência apresenta {string} com quantidade {string} e unidade {string}')
    void verifyDraft(String name, String quantity, String unit) {
        def values = WebUI.executeJavaScript(
            'return Array.from(arguments, path => document.evaluate(path, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue.value)',
            [field(name, 'quantity'), field(name, 'unit')]
        )
        assert values == [quantity, unit]
    }

    @When('defino {string} em {string} com {string} {string} e validade {string}')
    void fillTransfer(String name, String category, String quantity, String unit, String expirationDate) {
        WebUI.selectOptionByValue(xpath(field(name, 'category')), category, false)
        WebUI.setText(xpath(field(name, 'quantity')), quantity)
        WebUI.selectOptionByValue(xpath(field(name, 'unit')), unit, false)
        WebUI.executeJavaScript(
            'document.evaluate(arguments[0], document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue.value = arguments[1]',
            [field(name, 'expirationDate'), expirationDate]
        )
    }

    @When('cancelo a transferência dos produtos')
    void cancelTransfer() {
        WebUI.click(css('.shopping-list-transfer-actions button[type="button"]'))
        WebUI.verifyElementNotPresent(css('#transfer-title'), 5)
    }

    @When('confirmo a transferência dos produtos')
    void confirmTransfer() {
        WebUI.click(css('.shopping-list-transfer-actions button[type="submit"]'))
        WebUI.waitForElementVisible(css('.shopping-list-success'), 10)
    }

    @Then('vejo a mensagem {string}')
    void verifyTransferMessage(String message) {
        WebUI.verifyElementText(css('.shopping-list-success'), message)
    }

    @Then('a secção de comprados fica vazia')
    void verifyNoPurchasedItems() {
        WebUI.verifyElementNotPresent(css('#bought-shopping-items-title'), 3)
    }

    @Then('vejo {string} por comprar')
    void verifyPending(String name) {
        TestObject row = xpath('//section[@aria-labelledby="pending-shopping-items-title"]//li[label/span[text()="' + name + '"]]')
        WebUI.verifyElementPresent(row, 10)
    }

    @When('reabro a aplicação e consulto a despensa')
    void reopenPantry() {
        WebUI.refresh()
        WebUI.waitForElementVisible(css('#open-pantry'), 10)
        WebUI.click(css('#open-pantry'))
        WebUI.waitForElementVisible(css('#food-list'), 10)
    }

    @Then('encontro {string} na despensa em {string} com {string} e validade {string}')
    void verifyPantryProduct(String name, String category, String quantity, String expirationDate) {
        String row = '//li[@class="pantry-item"][.//strong[text()="' + name + '"]]'
        WebUI.verifyElementText(xpath(row + '//span[@class="pantry-category"]'), category)
        WebUI.verifyElementText(xpath(row + '//div[@class="pantry-item-detail"]/span[1]'), 'Quantidade: ' + quantity)
        WebUI.verifyElementText(xpath(row + '//div[@class="pantry-item-detail"]/span[2]'), 'Validade: ' + expirationDate)
    }
}
