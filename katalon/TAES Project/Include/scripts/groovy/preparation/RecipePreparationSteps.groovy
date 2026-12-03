package preparation

import com.kms.katalon.core.testobject.ConditionType
import com.kms.katalon.core.testobject.SelectorMethod
import com.kms.katalon.core.testobject.TestObject
import com.kms.katalon.core.webui.keyword.WebUiBuiltInKeywords as WebUI
import io.cucumber.java.en.Then
import io.cucumber.java.en.When

class RecipePreparationSteps {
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

    private static String preparedRecipePath() {
        return '//article[.//h3[text()="Arroz com cenoura US22"]]'
    }

    @When('seleciono a opção de guardar a receita')
    void chooseToSave() {
        TestObject checkbox = css('.cooking-review input[type="checkbox"]')
        WebUI.click(checkbox)
        WebUI.verifyElementChecked(checkbox, 5)
    }

    @Then('vejo {int} no contador do resumo de conclusão')
    void verifySummaryCount(int count) {
        TestObject counter = css('.cooking-preparation-count strong')
        WebUI.waitForElementVisible(counter, 10)
        WebUI.verifyElementText(counter, count.toString())
    }

    @Then('vejo a confirmação de que a receita ficou guardada')
    void verifySaveConfirmation() {
        TestObject confirmation = xpath('//p[normalize-space()="Receita guardada no livro de receitas."]')
        WebUI.verifyElementPresent(confirmation, 10)
    }

    @When('volto do resumo à receita')
    void returnToRecipe() {
        WebUI.click(xpath('//button[normalize-space()="Voltar à receita"]'))
    }

    @Then('vejo {int} no histórico de preparações da receita')
    void verifyRecipeHistory(int count) {
        TestObject counter = css('.recipe-preparation-counter strong')
        WebUI.waitForElementVisible(counter, 10)
        WebUI.verifyElementText(counter, count.toString())
    }

    @When('consulto as receitas guardadas depois de recarregar a aplicação')
    void openSavedRecipes() {
        WebUI.refresh()
        WebUI.waitForElementVisible(css('#open-recipes'), 10)
        WebUI.click(css('#open-recipes'))
        WebUI.click(xpath('//button[starts-with(normalize-space(), "Receitas guardadas (")]'))
        WebUI.verifyElementText(css('.recipes-list-heading h2'), 'Receitas guardadas')
    }

    @Then('a receita preparada aparece nas receitas guardadas')
    void verifyRecipeIsSaved() {
        WebUI.verifyElementPresent(xpath(preparedRecipePath()), 10)
    }

    @Then('a receita preparada não aparece nas receitas guardadas')
    void verifyRecipeIsNotSaved() {
        WebUI.verifyElementNotPresent(xpath(preparedRecipePath()), 3)
    }

    @When('começo outra preparação da receita guardada')
    void openSummaryForSavedRecipe() {
        WebUI.click(xpath(preparedRecipePath() + '//button'))
        WebUI.click(xpath('//button[normalize-space()="Iniciar modo de preparação"]'))
        WebUI.click(xpath('//nav//button[normalize-space()="Concluir receita"]'))
        WebUI.verifyElementText(css('#cooking-summary-title'), 'Resumo de consumos')
    }

    @Then('vejo que a receita já está guardada')
    void verifyRecipeWasAlreadySaved() {
        WebUI.verifyElementPresent(xpath('//p[normalize-space()="Esta receita já está guardada."]'), 10)
        WebUI.verifyElementNotPresent(css('.cooking-review input[type="checkbox"]'), 3)
    }
}
