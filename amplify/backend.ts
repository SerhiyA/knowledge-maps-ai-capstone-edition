import { defineBackend } from '@aws-amplify/backend';
import * as cdk from 'aws-cdk-lib';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import { auth } from './auth/resource';
import { data } from './data/resource';
import { agenticPipeline, generateAgenticArticle, generateAllArticles } from './functions';
import { storage } from './storage/resource';

const backend = defineBackend({
  auth,
  data,
  storage,
  agenticPipeline,
  generateAgenticArticle,
  generateAllArticles,
});

const dataStack = cdk.Stack.of(backend.data);
const checkpointTable = new dynamodb.Table(dataStack, 'AgenticCheckpointTable', {
  partitionKey: { name: 'pk', type: dynamodb.AttributeType.STRING },
  sortKey: { name: 'sk', type: dynamodb.AttributeType.STRING },
  billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
  removalPolicy: cdk.RemovalPolicy.DESTROY,
});

const agenticLambda = backend.agenticPipeline.resources.lambda;
checkpointTable.grantReadWriteData(agenticLambda);

const agenticLambdaFn = agenticLambda.node.defaultChild as any;
agenticLambdaFn.addPropertyOverride('Environment.Variables.CHECKPOINT_TABLE_NAME', checkpointTable.tableName);
