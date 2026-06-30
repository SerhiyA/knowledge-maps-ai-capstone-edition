import { type ClientSchema, a, defineData } from '@aws-amplify/backend';
import { agenticPipeline } from '../functions/agentic-pipeline/resource';
import { generateAgenticArticle } from '../functions/generate-agentic-article/resource';
import { generateAllArticles } from '../functions/generate-all-articles/resource';

const schema = a
  .schema({
    DataStatus: a.enum(['EMPTY', 'GENERATING', 'READY', 'ERROR']),
    AgenticSessionStatus: a.enum(['RUNNING', 'WAITING_FOR_INPUT', 'COMPLETED', 'ERROR']),
    AgenticMessageRole: a.enum(['user', 'assistant', 'system']),
    ArticleGenerationMode: a.enum(['skip', 'overwrite']),
    RagMode: a.enum(['VECTOR', 'GRAPH']),

    Course: a
      .model({
        id: a.id().required(),
        name: a.string().required(),
        description: a.string(),
        focusAreas: a.string(),
        audienceInfo: a.string(),
        vectorStoreId: a.string(),
        ragMode: a.ref('RagMode'),
        authors: a.id().array().required(),
        compositeMaps: a.hasMany('CompositeMap', 'courseId'),
        assets: a.hasMany('CourseAsset', 'courseId'),
        createdAt: a.datetime().required(),
        updatedAt: a.datetime().required(),
      })
      .authorization((allow) => [allow.authenticated()]),

    CourseAsset: a
      .model({
        id: a.id().required(),
        courseId: a.id().required(),
        course: a.belongsTo('Course', 'courseId'),
        name: a.string().required(),
        url: a.string().required(),
        createdAt: a.datetime().required(),
        updatedAt: a.datetime().required(),
      })
      .secondaryIndexes((index) => [index('courseId').sortKeys(['name'])])
      .authorization((allow) => [allow.authenticated()]),

    CompositeMap: a
      .model({
        id: a.id().required(),
        rootMapConceptKey: a.string(),
        courseId: a.id().required(),
        course: a.belongsTo('Course', 'courseId'),
        maps: a.hasMany('Map', 'compositeMapId'),
        articles: a.hasMany('Article', 'compositeMapId'),
        name: a.string().required(),
        description: a.string(),
        status: a.ref('DataStatus'),
        statusMessage: a.string(),
        createdAt: a.datetime().required(),
        updatedAt: a.datetime().required(),
      })
      .secondaryIndexes((index) => [index('courseId')])
      .authorization((allow) => [allow.authenticated()]),

    Map: a
      .model({
        id: a.string().required(),
        conceptKey: a.string().required(),
        compositeMapId: a.id().required(),
        compositeMap: a.belongsTo('CompositeMap', 'compositeMapId'),
        nodes: a.hasMany('Node', 'mapId'),
        edges: a.hasMany('Edge', 'mapId'),
        status: a.ref('DataStatus'),
        statusMessage: a.string(),
        createdAt: a.datetime().required(),
        updatedAt: a.datetime().required(),
      })
      .secondaryIndexes((index) => [index('compositeMapId').sortKeys(['conceptKey'])])
      .authorization((allow) => [allow.authenticated()]),

    Node: a
      .model({
        id: a.id().required(),
        mapId: a.id().required(),
        map: a.belongsTo('Map', 'mapId'),
        compositeMapId: a.id().required(),
        conceptKey: a.string().required(),
        label: a.string().required(),
        description: a.string().default(''),
        articleStatus: a.ref('DataStatus'),
        childMapStatus: a.ref('DataStatus'),
        createdAt: a.datetime().required(),
        updatedAt: a.datetime().required(),
      })
      .secondaryIndexes((index) => [
        index('mapId'),
        index('compositeMapId').sortKeys(['conceptKey']),
      ])
      .authorization((allow) => [allow.authenticated()]),

    Edge: a
      .model({
        id: a.id().required(),
        mapId: a.id().required(),
        map: a.belongsTo('Map', 'mapId'),
        compositeMapId: a.id().required(),
        from: a.string().required(),
        to: a.string().required(),
        label: a.string().required(),
        createdAt: a.datetime().required(),
        updatedAt: a.datetime().required(),
      })
      .authorization((allow) => [allow.authenticated()]),

    Article: a
      .model({
        id: a.id().required(),
        conceptKey: a.string().required(),
        content: a.string().required(),
        compositeMapId: a.id().required(),
        compositeMap: a.belongsTo('CompositeMap', 'compositeMapId'),
        status: a.ref('DataStatus'),
        statusMessage: a.string(),
        sourceCitationsJson: a.string(),
        createdAt: a.datetime().required(),
        updatedAt: a.datetime().required(),
      })
      .secondaryIndexes((index) => [index('compositeMapId').sortKeys(['conceptKey'])])
      .authorization((allow) => [allow.authenticated()]),

    AgenticSession: a
      .model({
        id: a.id().required(),
        courseId: a.id(),
        threadId: a.string().required(),
        status: a.ref('AgenticSessionStatus').required(),
        statusMessage: a.string(),
        userId: a.string().required(),
        resultMapJson: a.string(),
        resultValidationJson: a.string(),
        vectorStoreId: a.string(),
        ragMode: a.ref('RagMode'),
        consumed: a.boolean(),
        // Disambiguates root-map sessions (null) from child-map sessions (set to the parent's
        // concept key). Reattach uses this so a root URL doesn't pick up a child session.
        parentConceptKey: a.string(),
        compositeMapId: a.id(),
        messages: a.hasMany('AgenticMessage', 'sessionId'),
        createdAt: a.datetime().required(),
        updatedAt: a.datetime().required(),
      })
      .secondaryIndexes((index) => [index('courseId')])
      .authorization((allow) => [allow.authenticated()]),

    AgenticMessage: a
      .model({
        id: a.id().required(),
        sessionId: a.id().required(),
        session: a.belongsTo('AgenticSession', 'sessionId'),
        role: a.ref('AgenticMessageRole').required(),
        content: a.string().required(),
        agentName: a.string(),
        isInterrupt: a.boolean().default(false),
        createdAt: a.datetime().required(),
        updatedAt: a.datetime().required(),
      })
      .secondaryIndexes((index) => [index('sessionId').sortKeys(['createdAt'])])
      .authorization((allow) => [allow.authenticated()]),

    startAgenticPipeline: a
      .mutation()
      .arguments({
        sessionId: a.string().required(),
        topic: a.string().required(),
        courseDescription: a.string(),
        focusAreas: a.string(),
        audienceInfo: a.string(),
        courseId: a.string().required(),
        assetPaths: a.string().array(),
        ragMode: a.string(),
        parentConceptKey: a.string(),
        compositeMapId: a.string(),
      })
      .returns(a.json())
      .authorization((allow) => [allow.authenticated()])
      .handler(a.handler.function(agenticPipeline).async()),

    continueAgenticPipeline: a
      .mutation()
      .arguments({
        sessionId: a.string().required(),
        userMessage: a.string().required(),
      })
      .returns(a.json())
      .authorization((allow) => [allow.authenticated()])
      .handler(a.handler.function(agenticPipeline).async()),

    reviseAgenticMap: a
      .mutation()
      .arguments({
        sessionId: a.string().required(),
        courseId: a.string().required(),
        instruction: a.string().required(),
        parentConceptKey: a.string(),
        compositeMapId: a.string(),
        mapId: a.string(),
      })
      .returns(a.json())
      .authorization((allow) => [allow.authenticated()])
      .handler(a.handler.function(agenticPipeline).async()),

    generateAgenticArticle: a
      .mutation()
      .arguments({
        courseId: a.string().required(),
        compositeMapId: a.string().required(),
        nodeId: a.string().required(),
        nodeConceptKey: a.string().required(),
        sessionId: a.string().required(),
        refinementInstructions: a.string(),
      })
      .returns(a.json())
      .authorization((allow) => [allow.authenticated()])
      .handler(a.handler.function(generateAgenticArticle).async()),

    generateAllArticles: a
      .mutation()
      .arguments({
        courseId: a.string().required(),
        compositeMapId: a.string().required(),
        mapId: a.string().required(),
        sessionId: a.string().required(),
        mode: a.ref('ArticleGenerationMode').required(),
      })
      .returns(a.json())
      .authorization((allow) => [allow.authenticated()])
      .handler(a.handler.function(generateAllArticles).async()),
  })
  .authorization((allow) => [
    allow.resource(agenticPipeline),
    allow.resource(generateAgenticArticle),
    allow.resource(generateAllArticles),
  ]);

export type Schema = ClientSchema<typeof schema>;

export const data = defineData({
  schema,
  authorizationModes: {
    defaultAuthorizationMode: 'userPool',
  },
});
