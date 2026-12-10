# TP-66 — Investigação: assistente de IA para receitas com sobras

Investigação de 18 de novembro de 2026. A decisão foi atualizada a 9 de dezembro de 2026.

# Decisão

Usar a API da Groq para gerar sugestões de receita na US12. O plano gratuito inclui modelos que devolvem JSON de acordo com um esquema. [Limites da Groq](https://console.groq.com/docs/rate-limits) · [Structured Outputs](https://console.groq.com/docs/structured-outputs)

O servidor usa `openai/gpt-oss-20b` por omissão. A equipa pode configurar outro modelo compatível em `GROQ_MODEL`.

# Pedido à API

O servidor envia `POST https://api.groq.com/openai/v1/chat/completions` com o modelo, as mensagens e o esquema JSON.

Os dados já existem no projeto:

- despensa: `name`, `quantity`, `unit` e `expirationDate`;
- perfil ativo: `servings`, `diet`, `allergies` e `excludedIngredients`.

Exemplo do conteúdo enviado pela aplicação ao serviço:

```json
{
  "ingredients": [
    { "name": "tomate", "quantity": 4, "unit": "un", "expirationDate": "2026-11-20" }
  ],
  "servings": 2,
  "diet": "vegetarian",
  "allergies": ["amendoim"],
  "excludedIngredients": ["coentros"]
}
```

A Groq devolve o JSON em `choices[0].message.content`. Quando há uma sugestão, o JSON tem a seguinte estrutura.

```json
{
  "recipe": {
    "title": "Tomate assado",
    "servings": 2,
    "estimatedMinutes": 25,
    "ingredients": [{ "name": "tomate", "quantity": "4 un" }],
    "steps": ["Corta o tomate e assa-o durante 20 minutos."]
  }
}
```

Quando a Groq não encontra uma sugestão, devolve `{"recipe":null}`. O servidor rejeita receitas sem título, ingredientes ou passos antes de as enviar para a interface.

# Integração no projeto

A interface envia os ingredientes e as preferências do perfil para `/api/recipe-suggestion`. O servidor chama a Groq, valida a resposta e devolve a receita. A chave fica no ambiente do servidor como `GROQ_API_KEY`. O Git ignora o ficheiro `.env`.

As alergias e exclusões seguem no pedido como restrições. A receita não é uma garantia de segurança alimentar, por isso o utilizador tem de confirmar os ingredientes antes de cozinhar.
