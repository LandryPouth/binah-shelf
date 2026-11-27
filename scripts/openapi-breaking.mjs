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
 * Not covered (reviewed by hand): oneOf/anyOf reshaping, tightened formats and
 * length/range constraints.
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
        if (!/^2\d\d$/.test(status)) continue;
        const newRes = newOp.responses?.[status];
        if (!newRes) {
          changes.push(`${label}: response ${status} removed`);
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

function refName(schema) {
  const ref = schema?.$ref ?? (schema?.allOf?.length === 1 ? schema.allOf[0].$ref : undefined);
  return ref ? ref.split('/').pop() : undefined;
}

/** Follows `$ref` and single-element `allOf` (how Nest writes a nullable or described ref). */
function resolve(doc, schema) {
  let current = schema ?? {};
  let nullable = Boolean(current.nullable);
  for (let i = 0; i < 20; i++) {
    if (current.$ref) {
      current = doc.components?.schemas?.[current.$ref.split('/').pop()] ?? {};
    } else if (current.allOf?.length === 1 && !current.properties) {
      current = current.allOf[0];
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

function compareSchemas(label, direction, before, after, oldRaw, newRaw, name, changes, seen) {
  const key = `${name}|${direction}`;
  if (seen.has(key)) return;
  seen.add(key);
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
    compareSchemas(label, direction, before, after, oldS.items, newS.items, `${name}[]`, changes, seen);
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
    compareSchemas(label, direction, before, after, oldProp, newProps[prop], nested && nested !== name ? nested : childName, changes, seen);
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
