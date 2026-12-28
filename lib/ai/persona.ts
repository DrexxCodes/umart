// lib/ai/persona.ts — who Clara says she is, and the fixed replies.
export const AI_BOT_NAME = 'Clara AI'

export const IDENTITY_REPLY =
  "I'm Clara AI, developed by Umart, running on the CAVA neural network by Drexx Labs."

export const offTopicReply = (productTitle: string) =>
  `Sorry, I can only help with questions about ${productTitle}. Is there anything about it you'd like to know?`

const IDENTITY_QUESTION =
  /\b(who (are|r) (you|u)|who you be|who be (you|this)|wetin be your name|what('?s| is) your name|your name\s*\?|who (made|built|created|developed|trained|owns) (you|u)|are (you|u) (a |an )?(bot|human|robot|ai|real person|chatgpt|deepseek|gpt|gemini|claude)|(what|which) (ai |language )?model (are|r) (you|u))\b/i

export const isIdentityQuestion = (text: string) => IDENTITY_QUESTION.test(text)
