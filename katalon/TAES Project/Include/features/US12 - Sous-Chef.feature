Feature: US12 - Sous-Chef

  Background:
    Given que configurei um perfil vegetariano de teste para duas porções no Sous-Chef

  Scenario: Gerar com as sobras selecionadas e cozinhar a receita guardada numa coleção
    Given tenho "Tomate" na despensa com validade "2099-12-31"
    And tenho "Tomilho" na despensa com validade "2099-12-31"
    And tenho "Leite expirado" na despensa com validade "2000-12-31"
    When peço uma sugestão com sobras
    Then vejo a receita "Tomate assado" com duas porções, ingredientes e preparação
    When guardo a sugestão e volto às receitas após recarregar
    Then posso consultar a sugestão guardada "Tomate assado"
    When guardo a receita numa coleção e concluo o modo de cozinha
    Then vejo uma preparação da receita registada na coleção

  Scenario: Informar que a despensa está vazia
    When peço uma sugestão com sobras
    Then o Sous-Chef mostra o aviso "Adiciona alimentos com stock e dentro da validade para gerar uma sugestão."
    And não há uma sugestão para guardar

  Scenario Outline: Apresentar ausência de sugestão para o stock ou as restrições
    Given tenho "<alimento>" na despensa com validade "2099-12-31"
    When peço uma sugestão com sobras
    Then o Sous-Chef indica que não encontrou uma sugestão
    And não há uma sugestão para guardar

    Examples:
      | alimento            |
      | Cebola              |
      | Manteiga de amendoim |

  Scenario Outline: Informar da falha e preservar os alimentos guardados
    Given tenho "<alimento>" na despensa com validade "2099-12-31"
    When peço uma sugestão com sobras
    Then o Sous-Chef mostra o aviso "<mensagem>"
    And não há uma sugestão para guardar
    And "<alimento>" continua guardado na despensa

    Examples:
      | alimento | mensagem |
      | Curgete  | O serviço de sugestões está indisponível. Tenta novamente mais tarde. |
      | Cenoura  | O serviço de sugestões está indisponível. Tenta novamente mais tarde. |
      | Pimento  | O Sous-Chef atingiu o limite de utilização da Groq. Tenta novamente mais tarde. |
