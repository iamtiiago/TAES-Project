Feature: US26 - Transferir produtos comprados para a despensa

  Background:
    Given que abri a aplicação com um perfil de teste para a lista de compras
    When abro a lista de compras no dashboard

  Scenario: Marcar produtos como comprados na lista
    When adiciono "Arroz US26" com quantidade "2" e unidade "un"
    And adiciono "Leite US26" com quantidade "1" e unidade "L"
    And marco "Arroz US26" como comprado
    And marco "Leite US26" como comprado
    Then vejo "Arroz US26" na secção de comprados
    And vejo "Leite US26" na secção de comprados

  Scenario: Definir os dados dos produtos antes da transferência
    When adiciono "Leite US26" com quantidade "1" e unidade "L"
    And marco "Leite US26" como comprado
    And abro a transferência dos produtos comprados
    Then a transferência apresenta "Leite US26" com quantidade "1" e unidade "L"
    When defino "Leite US26" em "Frigorífico" com "500" "ml" e validade "2099-12-01"
    Then a transferência apresenta "Leite US26" com quantidade "500" e unidade "ml"
    When cancelo a transferência dos produtos
    Then vejo "Leite US26" na lista com quantidade "1 L"

  Scenario: Transferir em conjunto apenas os produtos marcados
    When adiciono "Arroz US26" com quantidade "2" e unidade "un"
    And adiciono "Leite US26" com quantidade "1" e unidade "L"
    And adiciono "Ovos US26" com quantidade "6" e unidade "un"
    And marco "Arroz US26" como comprado
    And marco "Leite US26" como comprado
    And abro a transferência dos produtos comprados
    Then a transferência apresenta 2 produtos
    When defino "Arroz US26" em "Despensa" com "750" "g" e validade "2099-12-31"
    And defino "Leite US26" em "Frigorífico" com "500" "ml" e validade "2099-12-01"
    And confirmo a transferência dos produtos
    Then vejo a mensagem "2 produtos foram transferidos para a despensa."
    And a secção de comprados fica vazia
    And vejo "Ovos US26" por comprar

  Scenario: Manter os produtos não marcados na lista de compras
    When adiciono "Leite US26" com quantidade "1" e unidade "L"
    And adiciono "Ovos US26" com quantidade "6" e unidade "un"
    And marco "Leite US26" como comprado
    And abro a transferência dos produtos comprados
    And defino "Leite US26" em "Frigorífico" com "1" "L" e validade "2099-12-01"
    And confirmo a transferência dos produtos
    And recarrego a aplicação e volto à lista de compras
    Then vejo "Ovos US26" por comprar
    And vejo "Ovos US26" na lista com quantidade "6 un"
    And a secção de comprados fica vazia

  Scenario: Conservar os produtos transferidos na despensa após reabrir a aplicação
    When adiciono "Arroz US26" com quantidade "2" e unidade "un"
    And adiciono "Leite US26" com quantidade "1" e unidade "L"
    And marco "Arroz US26" como comprado
    And marco "Leite US26" como comprado
    And abro a transferência dos produtos comprados
    And defino "Arroz US26" em "Despensa" com "750" "g" e validade "2099-12-31"
    And defino "Leite US26" em "Frigorífico" com "500" "ml" e validade "2099-12-01"
    And confirmo a transferência dos produtos
    Then vejo a mensagem "2 produtos foram transferidos para a despensa."
    When reabro a aplicação e consulto a despensa
    Then encontro "Arroz US26" na despensa em "Despensa" com "750 g" e validade "31/12/2099"
    And encontro "Leite US26" na despensa em "Frigorífico" com "500 ml" e validade "01/12/2099"
