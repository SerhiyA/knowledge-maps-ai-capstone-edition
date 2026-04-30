# Agentic Course Capstone

A focused capstone extraction of the agentic course-generation workflow.

## Scope

This project intentionally keeps only the vertical slice needed for the demo:

- Cognito signup/signin
- User dashboard with authored courses
- Course detail page with concept maps
- Agentic course creation workspace
- React Flow concept map renderer
- Article sidebar with source citations
- PDF/source sidebar
- Amplify Gen 2 backend for course/map/article persistence
- LangGraph-based agentic pipeline

The larger LMS/admin/analytics features from the source repository are intentionally not included.

## Main Routes

- `/signin`
- `/signup`
- `/dashboard`
- `/courses/:courseId`
- `/create-agentic-course`
- `/agentic-course/course/:courseId/:conceptKey?`

## Backend

The backend keeps the minimal models required by the agentic workflow: `Course`, `CourseAsset`, `CompositeMap`, `Map`, `Node`, `Edge`, `Article`, `AgenticSession`, and `AgenticMessage`.

## Run Locally with Amplify Sandbox

Use the project Node version:

```bash
nvm use v20.18.1
```

Install dependencies:

```bash
yarn install
```

Configure the backend secrets used by the agentic pipeline:

```bash
npx ampx sandbox secret set OPEN_API_KEY
npx ampx sandbox secret set GEMINI_API_KEY
```

Start the Amplify sandbox from the project root:
```bash
npx dotenvx run --env-file=.env.local -- ampx sandbox --stream-function-logs
```


Keep the sandbox process running. It provisions the Gen 2 backend and writes a real `amplify_outputs.json` for the frontend. The checked-in `amplify_outputs.json` is only a placeholder, so auth/data/storage calls will not work until the sandbox generates real outputs.

In a second terminal, start the frontend:

```bash
nvm use v20.18.1
yarn dev --host 127.0.0.1
```

Open:

```txt
http://127.0.0.1:5173/
```

## Validation Commands

Build the frontend:

```bash
yarn build
```

Type-check the Amplify backend:

```bash
npx tsc --noEmit -p amplify/tsconfig.json
```

## Required Services

The local sandbox needs AWS credentials that can create Amplify/CDK resources. The agentic Lambda functions also require:

- `OPEN_API_KEY` for OpenAI Responses API and file search
- `GEMINI_API_KEY` for Gemini-based map evaluation

