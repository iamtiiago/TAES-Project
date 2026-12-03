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

WebUI.click(findTestObject('Page_SmartPantry/button_open-recipes'))

WebUI.click(findTestObject('Page_SmartPantry/button_Ver receita'))

WebUI.click(findTestObject('Page_SmartPantry/span_Em falta_ 3 un'))

WebUI.click(findTestObject('Page_SmartPantry/li_AcarEm falta_ 180 g'))

WebUI.click(findTestObject('Page_SmartPantry/span_Em falta_ 200 g'))

WebUI.click(findTestObject('Page_SmartPantry/button_Adicionar  lista de compras'))

WebUI.click(findTestObject('Page_SmartPantry/button_Lista de compras'))

WebUI.click(findTestObject('Page_SmartPantry/input_Acar'))

WebUI.click(findTestObject('Page_SmartPantry/input_Chocolate em p'))

WebUI.click(findTestObject('Page_SmartPantry/button_Transferir para a despensa'))

WebUI.click(findTestObject('Page_SmartPantry/button_Confirmar transferncia'))

WebUI.click(findTestObject('Page_SmartPantry/button_Voltar'))

