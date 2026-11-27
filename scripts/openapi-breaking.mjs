/**
 * Breaking changes between two OpenAPI 3.0 documents, from the point of view of
 * the clients already built on the old one (the web app and its generated client).
 *
 * Responses (what clients read): a removed operation, success status or field,
 * a changed type, a field that becomes optional or nullable, an enum that gains a
 * value (an exhaustive switch on the web side no longer covers it).
 * Requests (what clients send): a new required field or parameter, a removed field
 * (the API rejects unknown fields), a changed type, an enum value or a JSON body no
 * longer accepted, a body that becomes required.
 *
 * Error responses (4xx/5xx, `default`) are compared like success responses: the web
 * reads `error.code`. Security that an operation did not require before is breaking.
 *
 * Not covered (reviewed by hand): oneOf/anyOf reshaping, tightened formats and
 * length/range constraints, changes to security schemes themselves. The list is not
 * exhaustive, so `api:check` never calls an unclassified change "non-breaking".
 *
 * Returns one human-readable line per change, naming the operation and the field.
 */
export function findBreakingChanges(before, after) {
  const changes = [];
  const methods = ['get', 'put', 'post', 'delete', 'patch', 'head', 'options'];
  for (const [path, item] of Object.entries(before.paths ?? {})) {
    for (const method of methods) {
      const oldOp = item?.[method];
      if (!oldOp) continue;
      const label = `${method.toUpperCase()} ${path}`;
      const newOp = after.paths?.[path]?.[method];
      if (!newOp) {
        changes.push(`${label}: operation removed`);
        continue;
      }
      compareSecurity(label, before, after, oldOp, newOp, changes);
      compareParameters(label, oldOp.parameters ?? [], newOp.parameters ?? [], changes);
      const oldBody = jsonSchema(oldOp.requestBody);
      const newBody = jsonSchema(newOp.requestBody);
      if (oldBody && newBody) {
        compareSchemas(`${label} request`, 'request', before, after, oldBody, newBody, refName(oldBody) ?? 'body', changes, new Set());
      } else if (!oldBody && newBody && newOp.requestBody?.required) {
        changes.push(`${label}: new required request body`);
      } else if (oldBody && !newBody && newOp.requestBody) {
        changes.push(`${label}: JSON request body no longer accepted`);
      }
      if (oldOp.requestBody && newOp.requestBody?.required && !oldOp.requestBody.required) {
        changes.push(`${label}: request body became required`);
      }
      for (const [status, oldRes] of Object.entries(oldOp.responses ?? {})) {
        const success = /^2\d\d$/.test(status);
        const newRes = newOp.responses?.[status];
        if (!newRes) {
          // A documented error that disappears is a documentation change; a success one is not.
          if (success) changes.push(`${label}: response ${status} removed`);
          continue;
        }
        const oldSchema = jsonSchema(oldRes);
        const newSchema = jsonSchema(newRes);
        if (oldSchema && !newSchema) changes.push(`${label} ${status}: JSON body removed`);
        if (oldSchema && newSchema) {
          compareSchemas(`${label} ${status}`, 'response', before, after, oldSchema, newSchema, refName(oldSchema) ?? 'body', changes, new Set());
        }
      }
    }
  }
  return changes;
}

function jsonSchema(holder) {
  return holder?.content?.['application/json']?.schema;
}

/** Only annotations (description, title, example…), no shape of its own. */
function isAnnotation(schema) {
  return !schema.$ref && !schema.type && !schema.properties && !schema.items && !schema.allOf && !schema.oneOf && !schema.anyOf && !schema.enum;
}

/** The `$ref` an `allOf` stands for, when it is one ref plus annotation elements (how Nest describes a ref). */
function singleRefOfAllOf(schema) {
  if (!Array.isArray(schema?.allOf) || schema.properties) return undefined;
  const refs = schema.allOf.filter((s) => !isAnnotation(s));
  return refs.length === 1 ? refs[0] : undefined;
}

function refName(schema) {
  const ref = schema?.$ref ?? singleRefOfAllOf(schema)?.$ref;
  return ref ? ref.split('/').pop() : undefined;
}

/** Follows `$ref` and single-element `allOf` (how Nest writes a nullable or described ref). */
function resolve(doc, schema) {
  let current = schema ?? {};
  let nullable = Boolean(current.nullable);
  for (let i = 0; i < 20; i++) {
    if (current.$ref) {
      current = doc.components?.schemas?.[current.$ref.split('/').pop()] ?? {};
    } else if (singleRefOfAllOf(current)) {
      current = singleRefOfAllOf(current);
    } else break;
    nullable ||= Boolean(current.nullable);
  }
  return { schema: current, nullable };
}

function typeOf(schema) {
  if (schema.type) return schema.type;
  if (schema.properties) return 'object';
  if (schema.enum) return typeof schema.enum[0];
  return undefined;
}

function compareSchemas(label, direction, before, after, oldRaw, newRaw, name, changes, seen, depth = 0) {
  // Deduplicate by the pair of schemas compared, never by name alone: the same component
  // can be compared to different ones under different properties.
  const oldRef = refName(oldRaw);
  const newRef = refName(newRaw);
  if (oldRef && newRef) {
    const key = `${direction}|${label}|${oldRef}>${newRef}`;
    if (seen.has(key)) return;
    seen.add(key);
  }
  if (depth > 32) return;
  const { schema: oldS, nullable: oldNull } = resolve(before, oldRaw);
  const { schema: newS, nullable: newNull } = resolve(after, newRaw);
  const oldType = typeOf(oldS);
  const newType = typeOf(newS);
  if (oldType && newType && oldType !== newType) {
    changes.push(`${label}: ${name}: type changed from ${oldType} to ${newType}`);
    return;
  }
  if (direction === 'response' && !oldNull && newNull) changes.push(`${label}: ${name}: became nullable`);
  if (direction === 'request' && oldNull && !newNull) changes.push(`${label}: ${name}: no longer accepts null`);

  if (oldS.enum && newS.enum && direction === 'request') {
    for (const v of oldS.enum) if (!newS.enum.includes(v)) changes.push(`${label}: ${name}: value ${JSON.stringify(v)} no longer accepted`);
  }
  if (oldS.enum && newS.enum && direction === 'response') {
    for (const v of newS.enum) if (!oldS.enum.includes(v)) changes.push(`${label}: ${name}: new value ${JSON.stringify(v)} clients do not know`);
  }

  if (oldType === 'array' || newType === 'array') {
    compareSchemas(label, direction, before, after, oldS.items, newS.items, `${name}[]`, changes, seen, depth + 1);
    return;
  }

  const oldProps = oldS.properties ?? {};
  const newProps = newS.properties ?? {};
  const oldReq = new Set(oldS.required ?? []);
  const newReq = new Set(newS.required ?? []);
  for (const [prop, oldProp] of Object.entries(oldProps)) {
    const childName = `${name}.${prop}`;
    if (!(prop in newProps)) {
      changes.push(`${label}: ${childName}: removed`);
      continue;
    }
    if (direction === 'response' && oldReq.has(prop) && !newReq.has(prop)) changes.push(`${label}: ${childName}: no longer required`);
    const nested = refName(oldProp);
    compareSchemas(label, direction, before, after, oldProp, newProps[prop], nested && nested !== name ? nested : childName, changes, seen, depth + 1);
  }
  if (direction === 'request') {
    for (const prop of newReq) {
      if (!(prop in oldProps) || !oldReq.has(prop)) changes.push(`${label}: ${name}.${prop}: new required field`);
    }
  }
}

function compareParameters(label, oldParams, newParams, changes) {
  const id = (p) => `${p.in}:${p.name}`;
  const oldIds = new Map(oldParams.map((p) => [id(p), p]));
  const newIds = new Map(newParams.map((p) => [id(p), p]));
  for (const [k, p] of oldIds) if (!newIds.has(k) && p.in !== 'header') changes.push(`${label}: ${p.in} parameter ${p.name} removed`);
  for (const [k, p] of newIds) {
    const old = oldIds.get(k);
    if (p.required && (!old || !old.required)) changes.push(`${label}: new required ${p.in} parameter ${p.name}`);
    if (old?.schema?.type && p.schema?.type && old.schema.type !== p.schema.type) {
      changes.push(`${label}: ${p.in} parameter ${p.name}: type changed from ${old.schema.type} to ${p.schema.type}`);
    }
    if (old?.schema?.enum && p.schema?.enum) {
      for (const v of old.schema.enum) {
        if (!p.schema.enum.includes(v)) changes.push(`${label}: ${p.in} parameter ${p.name}: value ${JSON.stringify(v)} no longer accepted`);
      }
    }
  }
}

/** Security an operation requires: its own, else the document's. An empty list means none. */
function requiredSecurity(doc, op) {
  const reqs = op.security ?? doc.security ?? [];
  if (reqs.some((r) => Object.keys(r).length === 0)) return []; // `{}` = anonymous allowed
  return reqs;
}

function compareSecurity(label, before, after, oldOp, newOp, changes) {
  const oldReqs = requiredSecurity(before, oldOp);
  const newReqs = requiredSecurity(after, newOp);
  if (!newReqs.length) return;
  const key = (r) => Object.keys(r).sort().join('+');
  const oldKeys = new Set(oldReqs.map(key));
  // A client that satisfied an old requirement still passes if it is still offered.
  if (oldReqs.length && newReqs.some((r) => oldKeys.has(key(r)))) return;
  changes.push(`${label}: now requires security (${newReqs.map(key).join(' or ')})`);
}
