import com.kms.katalon.core.cucumber.keyword.CucumberBuiltinKeywords as CucumberKW

CucumberKW.GLUE = ['shopping', 'shoppingtransfer']
CucumberKW.runFeatureFile('Include/features/US26 - Transferir produtos comprados para a despensa.feature')
