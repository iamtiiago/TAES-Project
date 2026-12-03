import static com.kms.katalon.core.checkpoint.CheckpointFactory.findCheckpoint
import static com.kms.katalon.core.testcase.TestCaseFactory.findTestCase
import static com.kms.katalon.core.testdata.TestDataFactory.findTestData
import static com.kms.katalon.core.testobject.ObjectRepository.findTestObject
import static com.kms.katalon.core.testobject.ObjectRepository.findWindowsObject
import com.kms.katalon.core.checkpoint.Checkpoint as Checkpoint
import com.kms.katalon.core.cucumber.keyword.CucumberBuiltinKeywords as CucumberKW
import com.kms.katalon.core.llm.keyword.LlmKeywords as LLM
import com.kms.katalon.core.mobile.keyword.MobileBuiltInKeywords as Mobile
import com.kms.katalon.core.model.FailureHandling as FailureHandling
import com.kms.katalon.core.testcase.TestCase as TestCase
import com.kms.katalon.core.testdata.TestData as TestData
import com.kms.katalon.core.testng.keyword.TestNGBuiltinKeywords as TestNGKW
import com.kms.katalon.core.testobject.TestObject as TestObject
import com.kms.katalon.core.webservice.keyword.WSBuiltInKeywords as WS
import com.kms.katalon.core.webui.keyword.WebUiBuiltInKeywords as WebUI
import com.kms.katalon.core.windows.keyword.WindowsBuiltinKeywords as Windows
import internal.GlobalVariable as GlobalVariable
import org.openqa.selenium.Keys as Keys

WebUI.openBrowser(null)

WebUI.navigateToUrl('http://localhost:5173/')

WebUI.click(findTestObject('Page_SmartPantry/button_save-profile'))

WebUI.click(findTestObject('Page_SmartPantry/button_open-shopping-list'))

WebUI.setText(findTestObject('Page_SmartPantry/input_Ex._ Leite'), 'Leite')

WebUI.setText(findTestObject('Page_SmartPantry/input_Quantidade'), '2')

WebUI.click(findTestObject('Page_SmartPantry/button_Adicionar  lista'))

WebUI.setText(findTestObject('Page_SmartPantry/input_Ex._ Leite'), 'arroz')

WebUI.setText(findTestObject('Page_SmartPantry/input_Quantidade'), '4')

WebUI.click(findTestObject('Page_SmartPantry/button_Adicionar  lista'))

WebUI.click(findTestObject('Page_SmartPantry/input_arroz'))

WebUI.click(findTestObject('Page_SmartPantry/button_Transferir para a despensa'))

WebUI.setText(findTestObject('Page_SmartPantry/input_Validade'), '2028-02-08')

WebUI.click(findTestObject('Page_SmartPantry/button_Confirmar transferncia'))

WebUI.click(findTestObject('Page_SmartPantry/button_Voltar'))

WebUI.click(findTestObject('Page_SmartPantry/button_open-pantry'))

WebUI.rightClick(findTestObject('Page_SmartPantry/span_Dentro da validade'))

WebUI.assertElementPresent(findTestObject('Page_SmartPantry/span_Dentro da validade'), 0)

