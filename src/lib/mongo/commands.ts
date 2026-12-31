import type { MessageKey } from '$lib/i18n/catalog';

export interface MongoHelpExample {
  operation: string;
  summaryKey: MessageKey;
  template: string;
}

export const MONGO_HELP: MongoHelpExample[] = [
  {
    operation: 'find',
    summaryKey: 'mongo.cmd.find',
    template: `{
  "operation": "find",
  "database": "tienda",
  "collection": "pedidos",
  "filter": { "estado": "pendiente" },
  "sort": { "total": -1 },
  "projection": { "_id": 0 }
}`
  },
  {
    operation: 'aggregate',
    summaryKey: 'mongo.cmd.aggregate',
    template: `{
  "operation": "aggregate",
  "database": "tienda",
  "collection": "pedidos",
  "pipeline": [
    { "$match": { "estado": "pagado" } },
    { "$group": { "_id": "$cliente", "total": { "$sum": "$total" } } },
    { "$sort": { "total": -1 } }
  ]
}`
  },
  {
    operation: 'countDocuments',
    summaryKey: 'mongo.cmd.countDocuments',
    template: `{
  "operation": "countDocuments",
  "database": "tienda",
  "collection": "pedidos",
  "filter": { "estado": "pendiente" }
}`
  },
  {
    operation: 'distinct',
    summaryKey: 'mongo.cmd.distinct',
    template: `{
  "operation": "distinct",
  "database": "tienda",
  "collection": "pedidos",
  "field": "estado",
  "filter": {}
}`
  },
  {
    operation: 'insertOne',
    summaryKey: 'mongo.cmd.insertOne',
    template: `{
  "operation": "insertOne",
  "database": "tienda",
  "collection": "pedidos",
  "document": { "cliente": "Ana", "total": 15, "estado": "pendiente" }
}`
  },
  {
    operation: 'updateMany',
    summaryKey: 'mongo.cmd.updateMany',
    template: `{
  "operation": "updateMany",
  "database": "tienda",
  "collection": "pedidos",
  "filter": { "estado": "pendiente" },
  "update": { "$set": { "estado": "pagado" } }
}`
  },
  {
    operation: 'deleteMany',
    summaryKey: 'mongo.cmd.deleteMany',
    template: `{
  "operation": "deleteMany",
  "database": "tienda",
  "collection": "pedidos",
  "filter": { "estado": "cancelado" }
}`
  }
];
