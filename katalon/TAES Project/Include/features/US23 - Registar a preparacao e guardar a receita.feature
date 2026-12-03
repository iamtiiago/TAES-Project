Feature: US23 - Registar a preparação e guardar a receita

  Background:
    Given que tenho uma receita de arroz e cenoura e stock para testar o consumo
    When chego ao resumo de consumos da refeição

  Scenario: Incrementar o contador ao confirmar a receita
    When confirmo o desconto de stock
    Then vejo 1 no contador do resumo de conclusão
    When volto do resumo à receita
    Then vejo 1 no histórico de preparações da receita

  Scenario: Guardar uma receita a partir do resumo de conclusão
    When seleciono a opção de guardar a receita
    And confirmo o desconto de stock
    Then vejo a confirmação de que a receita ficou guardada
    When consulto as receitas guardadas depois de recarregar a aplicação
    Then a receita preparada aparece nas receitas guardadas
    When começo outra preparação da receita guardada
    Then vejo que a receita já está guardada

  Scenario: Concluir sem guardar a receita
    When confirmo o desconto de stock
    Then vejo 1 no contador do resumo de conclusão
    When consulto as receitas guardadas depois de recarregar a aplicação
    Then a receita preparada não aparece nas receitas guardadas

  Scenario: Guardar e registar a preparação sem descontar stock
    When seleciono a opção de guardar a receita
    And concluo a refeição sem atualizar o stock
    Then vejo 1 no contador do resumo de conclusão
    And vejo a confirmação de que a receita ficou guardada
    When volto a abrir a despensa depois de recarregar a aplicação
    Then o saldo de "Arroz US22" é "500 g"
    And o saldo de "Cenoura US22" é "100 g"
    When consulto as receitas guardadas depois de recarregar a aplicação
    Then a receita preparada aparece nas receitas guardadas
