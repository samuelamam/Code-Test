import { ApolloServer } from '@apollo/server'
import { startStandaloneServer } from '@apollo/server/standalone'
import { GraphQLError } from 'graphql'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = path.dirname(fileURLToPath(import.meta.url))
const dataRoot = path.resolve(root, '..')

const typeDefs = `
type Action {
  _id: ID!
  createdAt: Long!
  updatedAt: Long
  name: String!
  description: String
  functionString: String
  resourceTemplateId: ID
  resourceTemplate: ResourceTemplate
}

type Trigger {
  _id: ID!
  createdAt: Long!
  updatedAt: Long
  name: String!
  description: String
  functionString: String
  resourceTemplateId: ID
  resourceTemplate: ResourceTemplate
}

type Response {
  _id: ID!
  createdAt: Long!
  updatedAt: Long
  name: String!
  description: String
  platforms: [ResponsePlatform]
}

type ResponsePlatform {
  integrationId: ID
  build: Int
  localeGroups: [ResponseLocaleGroup]
}

type ResponseLocaleGroup {
  localeGroupId: ID
  variations: [ResponseVariation]
}

type ResponseVariation {
  name: String!
  responses: JSON
}

type ResourceTemplate {
  _id: ID!
  createdAt: Long
  updatedAt: Long
  name: String!
  description: String
  schema: JSON
  integrationId: String
  functionString: String
  key: String
}

type NodeObject {
  _id: ID!
  createdAt: Long!
  updatedAt: Long
  name: String!
  description: String
  parents: [NodeObject]
  parentIds: [ID]
  root: Boolean
  trigger: Trigger
  triggerId: ID
  responses: [Response]
  responseIds: [ID]
  actions: [Action]
  actionIds: [ID]
  priority: Float
  compositeId: ID
  global: Boolean
  colour: String
}

type Query {
  node(nodeId: ID!): NodeObject
}

scalar JSON
scalar Long
`

const json = async name => JSON.parse(await readFile(path.join(dataRoot, name), 'utf8'))

const [nodes, triggers, responses, actions, resourceTemplates] = await Promise.all([
  json('node.json'),
  json('trigger.json'),
  json('response.json'),
  json('action.json'),
  json('resourceTemplate.json')
])

const byId = values => new Map(values.map(value => [String(value._id), value]))
const nodeById = byId(nodes)
const triggerById = byId(triggers)
const responseById = byId(responses)
const actionById = byId(actions)
const templateById = byId(resourceTemplates)

const nodesWithRelations = node => {
  if (!node) return null
  const actionIds = node.actions ?? node.postActions ?? []
  return {
    ...node,
    parentIds: node.parents ?? [],
    responseIds: node.responses ?? [],
    actionIds,
    parents: (node.parents ?? []).map(id => nodeById.get(String(id))).filter(Boolean),
    trigger: node.trigger ? triggerById.get(String(node.trigger)) : null,
    responses: (node.responses ?? []).map(id => responseById.get(String(id))).filter(Boolean),
    actions: actionIds.map(id => actionById.get(String(id))).filter(Boolean)
  }
}

const resolvers = {
  Long: {
    __serialize: value => Number(value),
    __parseValue: value => Number(value),
    __parseLiteral: node => Number(node.value)
  },
  JSON: {
    __serialize: value => value,
    __parseValue: value => value,
    __parseLiteral: node => node.value
  },
  Query: {
    node: (_, { nodeId }) => nodesWithRelations(nodeById.get(String(nodeId)))
  },
  Action: {
    resourceTemplate: action => templateById.get(String(action.resourceTemplateId)) ?? null
  },
  Trigger: {
    resourceTemplate: trigger => templateById.get(String(trigger.resourceTemplateId)) ?? null
  }
}

const server = new ApolloServer({ typeDefs, resolvers })
const expectedToken = process.env.API_TOKEN || 'dev-token'

const { url } = await startStandaloneServer(server, {
  listen: { port: Number(process.env.PORT) || 4000 },
  context: async ({ req }) => {
    const header = req.headers.authorization || ''
    const [scheme, token] = header.split(' ')
    if (scheme !== 'Bearer' || token !== expectedToken) {
      throw new GraphQLError('Unauthorized', {
        extensions: {
          code: 'UNAUTHENTICATED',
          http: { status: 401 }
        }
      })
    }
    return { token }
  }
})

console.log(`GraphQL server ready at ${url}`)
