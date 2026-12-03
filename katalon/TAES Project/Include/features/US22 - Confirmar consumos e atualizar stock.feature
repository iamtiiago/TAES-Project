Feature: US22 - Confirmar consumos e atualizar o stock

  Background:
    Given que tenho uma receita de arroz e cenoura e stock para testar o consumo
    When chego ao resumo de consumos da refeição

  Scenario: Apresentar os ingredientes e as quantidades da receita
    Then vejo "Arroz US22" no resumo com "200" na unidade "g"
    And vejo "Cenoura US22" no resumo com "100" na unidade "g"

  Scenario: Ajustar as quantidades e descontar apenas o que foi consumido
    When ajusto o consumo de "Arroz US22" para "125"
    And ajusto o consumo de "Cenoura US22" para "40"
    And confirmo o desconto de stock
    Then vejo a confirmação "Despensa atualizada."
    When volto a abrir a despensa depois de recarregar a aplicação
    Then o saldo de "Arroz US22" é "375 g"
    And o saldo de "Cenoura US22" é "60 g"

  Scenario: Remover o alimento cujo stock se esgotou
    When confirmo o desconto de stock
    Then vejo a confirmação "Despensa atualizada."
    When volto a abrir a despensa depois de recarregar a aplicação
    Then o saldo de "Arroz US22" é "300 g"
    And "Cenoura US22" já não aparece na despensa

  Scenario: Concluir sem atualizar a despensa
    When ajusto o consumo de "Arroz US22" para "125"
    And concluo a refeição sem atualizar o stock
    Then vejo a confirmação "Refeição concluída sem atualizar a despensa."
    When volto a abrir a despensa depois de recarregar a aplicação
    Then o saldo de "Arroz US22" é "500 g"
    And o saldo de "Cenoura US22" é "100 g"

  Scenario: Corrigir o consumo quando o stock é insuficiente
    When ajusto o consumo de "Arroz US22" para "600"
    And confirmo o desconto de stock
    Then vejo o erro de stock insuficiente para "Arroz US22"
    When ajusto o consumo de "Arroz US22" para "100"
    And confirmo o desconto de stock
    Then vejo a confirmação "Despensa atualizada."
    When volto a abrir a despensa depois de recarregar a aplicação
    Then o saldo de "Arroz US22" é "400 g"
    And "Cenoura US22" já não aparece na despensa
