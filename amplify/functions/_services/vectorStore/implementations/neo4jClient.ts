import neo4j, { type Driver } from 'neo4j-driver';

let driver: Driver | null = null;

export function getNeo4jDriver(): Driver {
  if (driver) return driver;
  const uri = process.env.NEO4J_URI;
  const user = process.env.NEO4J_USERNAME;
  const password = process.env.NEO4J_PASSWORD;
  if (!uri || !user || !password) {
    throw new Error('Neo4j connection env vars missing (NEO4J_URI/USERNAME/PASSWORD)');
  }
  driver = neo4j.driver(uri, neo4j.auth.basic(user, password));
  return driver;
}

export async function closeNeo4jDriver(): Promise<void> {
  if (driver) {
    await driver.close();
    driver = null;
  }
}

async function run(cypher: string, params: Record<string, unknown>) {
  const session = getNeo4jDriver().session();
  try {
    return await session.run(cypher, params);
  } finally {
    await session.close();
  }
}

export const runWrite = run;
export const runRead = run;
