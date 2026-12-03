package consumption

import com.kms.katalon.core.model.FailureHandling
import com.kms.katalon.core.testobject.ConditionType
import com.kms.katalon.core.testobject.SelectorMethod
import com.kms.katalon.core.testobject.TestObject
import com.kms.katalon.core.webui.driver.DriverFactory
import com.kms.katalon.core.webui.keyword.WebUiBuiltInKeywords as WebUI
import io.cucumber.java.After
import io.cucumber.java.en.Given
import io.cucumber.java.en.Then
import io.cucumber.java.en.When
import org.openqa.selenium.JavascriptExecutor

class RecipeConsumptionSteps {
    private static final String APP_URL = 'http://localhost:5173/'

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

    private static TestObject quantityField(String name) {
        return xpath('//div[@class="recipe-cooking-ingredient"][label/strong[text()="' + name + '"]]/input')
    }

    private static String pantryRow(String name) {
        return '//li[@class="pantry-item"][.//strong[text()="' + name + '"]]'
    }

    @Given('que tenho uma receita de arroz e cenoura e stock para testar o consumo')
    void prepareRecipeAndPantry() {
        WebUI.openBrowser(APP_URL)
        if (WebUI.waitForElementVisible(css('#profile-name'), 3, FailureHandling.OPTIONAL)) {
            WebUI.setText(css('#profile-name'), 'Perfil de teste US22')
            WebUI.click(css('#save-profile'))
        }
        WebUI.waitForElementVisible(css('#open-recipes'), 10)

        JavascriptExecutor browser = (JavascriptExecutor) DriverFactory.getWebDriver()
        def error = browser.executeAsyncScript('''
            const done = arguments[arguments.length - 1];
            const request = indexedDB.open('SmartPantryDB');
            request.onerror = () => done(request.error.message);
            request.onsuccess = () => {
                const db = request.result;
                const tx = db.transaction(['pantry', 'recipes'], 'readwrite');
                tx.oncomplete = () => { db.close(); done(null); };
                tx.onabort = () => { db.close(); done(tx.error.message); };
                const ingredients = [
                    { name: 'Arroz US22', quantity: 200, unit: 'g' },
                    { name: 'Cenoura US22', quantity: 100, unit: 'g' },
                ];
                const pantry = tx.objectStore('pantry');
                for (const [index, ingredient] of ingredients.entries()) {
                    pantry.put({
                        ...ingredient, id: 22001 + index, quantity: index === 0 ? 500 : 100,
                        category: 'Despensa', expirationDate: '2099-12-31',
                    });
                }
                tx.objectStore('recipes').put({
                    id: 22001, name: 'Arroz com cenoura US22', description: 'Receita de teste',
                    preparationTime: 20, mealType: 'Almoço', servings: 2, ingredients,
                    instructions: ['Coze o arroz e a cenoura.'], preparationCount: 0,
                });
            };
        ''')
        assert error == null : error
    }

    @When('chego ao resumo de consumos da refeição')
    void openConsumptionSummary() {
        WebUI.click(css('#open-recipes'))
        TestObject recipe = xpath('//article[.//h3[text()="Arroz com cenoura US22"]]//button')
        WebUI.waitForElementVisible(recipe, 10)
        WebUI.click(recipe)
        WebUI.click(xpath('//button[normalize-space()="Iniciar modo de preparação"]'))
        WebUI.click(xpath('//nav//button[normalize-space()="Concluir receita"]'))
        WebUI.verifyElementText(css('#cooking-summary-title'), 'Resumo de consumos')
    }

    @Then('vejo {string} no resumo com {string} na unidade {string}')
    void verifyIngredient(String name, String quantity, String unit) {
        TestObject label = xpath('//label[strong[text()="' + name + '"]]/span')
        WebUI.verifyElementText(label, 'Quantidade a descontar (' + unit + ')')
        WebUI.verifyElementAttributeValue(quantityField(name), 'value', quantity, 5)
    }

    @When('ajusto o consumo de {string} para {string}')
    void editQuantity(String name, String quantity) {
        WebUI.setText(quantityField(name), quantity)
    }

    @When('confirmo o desconto de stock')
    void confirmStockUpdate() {
        WebUI.click(css('.cooking-review button[type="submit"]'))
    }

    @When('concluo a refeição sem atualizar o stock')
    void skipStockUpdate() {
        WebUI.click(xpath('//button[normalize-space()="Concluir sem atualizar a despensa"]'))
    }

    @Then('vejo a confirmação {string}')
    void verifyCompletion(String message) {
        TestObject status = css('.cooking-complete [role="status"]')
        WebUI.waitForElementVisible(status, 10)
        WebUI.verifyElementText(status, message)
    }

    @Then('vejo o erro de stock insuficiente para {string}')
    void verifyInsufficientStock(String name) {
        TestObject error = css('.cooking-review [role="alert"]')
        WebUI.waitForElementVisible(error, 10)
        assert WebUI.getText(error).startsWith('Stock insuficiente de ' + name + '.')
    }

    @When('volto a abrir a despensa depois de recarregar a aplicação')
    void openPantryAfterReload() {
        WebUI.refresh()
        WebUI.waitForElementVisible(css('#open-pantry'), 10)
        WebUI.click(css('#open-pantry'))
        WebUI.waitForElementVisible(css('#food-list'), 10)
    }

    @Then('o saldo de {string} é {string}')
    void verifyRemainingStock(String name, String quantity) {
        TestObject amount = xpath(pantryRow(name) + '//div[@class="pantry-item-detail"]/span[1]')
        WebUI.waitForElementVisible(amount, 10)
        WebUI.verifyElementText(amount, 'Quantidade: ' + quantity)
    }

    @Then('{string} já não aparece na despensa')
    void verifyDepletedStock(String name) {
        WebUI.verifyElementNotPresent(xpath(pantryRow(name)), 3)
    }

    @After
    void closeBrowser() {
        WebUI.closeBrowser()
    }
}
