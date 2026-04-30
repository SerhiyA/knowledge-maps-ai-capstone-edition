type AmplifyFunctionEnv = Record<string, string> & {
  AWS_ACCESS_KEY_ID: string;
  AWS_SECRET_ACCESS_KEY: string;
  AWS_SESSION_TOKEN: string;
  AWS_REGION: string;
  AMPLIFY_DATA_DEFAULT_NAME: string;
};

declare module '$amplify/env/agentic-pipeline' {
  export const env: AmplifyFunctionEnv & {
    OPEN_API_KEY: string;
    GEMINI_API_KEY: string;
    CHECKPOINT_TABLE_NAME: string;
    COURSE_ASSETS_BUCKET_NAME: string;
    DEBUG: string;
  };
}

declare module '$amplify/env/generate-agentic-article' {
  export const env: AmplifyFunctionEnv & {
    OPEN_API_KEY: string;
    GEMINI_API_KEY: string;
    DEBUG: string;
  };
}

declare module '$amplify/env/generate-all-articles' {
  export const env: AmplifyFunctionEnv & {
    OPEN_API_KEY: string;
    GEMINI_API_KEY: string;
    BATCH_ARTICLE_CONCURRENCY: string;
    DEBUG: string;
  };
}
