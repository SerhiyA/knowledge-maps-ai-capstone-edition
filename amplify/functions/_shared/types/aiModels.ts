type TSupportedAiModels = 'gpt-4o-mini' | 'gpt-5-mini' | 'o4-mini' | 'gemini-2.5-flash' | 'gemini-2.5-flash-lite';

enum SupportedAiModels {
    GPT_4O_MINI = 'gpt-4o-mini',
    GPT_5_MINI = 'gpt-5-mini',
    GPT_O4_MINI = 'o4-mini',
    GEMINI_2_5_FLASH = 'gemini-2.5-flash',
    GEMINI_2_5_FLASH_LITE = 'gemini-2.5-flash-lite',
}

export type { TSupportedAiModels };
export { SupportedAiModels };