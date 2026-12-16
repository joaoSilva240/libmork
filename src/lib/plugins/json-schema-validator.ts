export type JsonSchemaPrimitiveType =
  | "object"
  | "array"
  | "string"
  | "number"
  | "integer"
  | "boolean"
  | "null";

export interface JsonSchemaNode {
  type?: JsonSchemaPrimitiveType | JsonSchemaPrimitiveType[];
  required?: string[];
  properties?: Record<string, JsonSchemaNode>;
  enum?: unknown[];
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  items?: JsonSchemaNode | JsonSchemaNode[];
  additionalProperties?: boolean | JsonSchemaNode;
}

export interface JsonSchemaValidationIssue {
  path: string;
  message: string;
}

export interface JsonSchemaValidationResult {
  valid: boolean;
  errors: JsonSchemaValidationIssue[];
}

export interface JsonSchemaValidationOptions {
  maxDepth?: number;
}

const DEFAULT_MAX_DEPTH = 32;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasOwn(obj: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function getOwnValue(obj: Record<string, unknown>, key: string): unknown {
  return Object.getOwnPropertyDescriptor(obj, key)?.value;
}

function matchesPrimitiveType(value: unknown, expectedType: JsonSchemaPrimitiveType): boolean {
  switch (expectedType) {
    case "object":
      return isPlainRecord(value);
    case "array":
      return Array.isArray(value);
    case "string":
      return typeof value === "string";
    case "number":
      return typeof value === "number" && Number.isFinite(value);
    case "integer":
      return typeof value === "number" && Number.isInteger(value);
    case "boolean":
      return typeof value === "boolean";
    case "null":
      return value === null;
    default:
      return false;
  }
}

function deepEqual(a: unknown, b: unknown, depth = 0): boolean {
  if (depth > DEFAULT_MAX_DEPTH) return false;
  if (Object.is(a, b)) return true;

  if (typeof a !== typeof b || a === null || b === null) {
    return false;
  }

  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) {
      return false;
    }
    for (let i = 0; i < a.length; i++) {
      if (!deepEqual(a[i], b[i], depth + 1)) {
        return false;
      }
    }
    return true;
  }

  if (isPlainRecord(a) && isPlainRecord(b)) {
    const keysA = Object.keys(a);
    const keysB = Object.keys(b);
    if (keysA.length !== keysB.length) {
      return false;
    }
    for (const key of keysA) {
      if (!hasOwn(b, key)) return false;
      if (!deepEqual(getOwnValue(a, key), getOwnValue(b, key), depth + 1)) {
        return false;
      }
    }
    return true;
  }

  return false;
}

function formatChildPath(parentPath: string, key: string | number): string {
  if (typeof key === "number") {
    return parentPath === "$" ? `$[${key}]` : `${parentPath}[${key}]`;
  }
  return parentPath === "$" ? `$.${key}` : `${parentPath}.${key}`;
}

function validateNode(
  value: unknown,
  rawSchema: unknown,
  path: string,
  depth: number,
  maxDepth: number,
  errors: JsonSchemaValidationIssue[],
): void {
  if (depth > maxDepth) {
    errors.push({
      path,
      message: `Profundidade máxima de validação (${maxDepth}) excedida.`,
    });
    return;
  }

  if (typeof rawSchema === "boolean") {
    if (!rawSchema) {
      errors.push({ path, message: "Valor não permitido pelo schema (schema booleano false)." });
    }
    return;
  }

  if (!isPlainRecord(rawSchema)) {
    return;
  }

  const schema = rawSchema as JsonSchemaNode;

  if (schema.type !== undefined) {
    const allowedTypes = Array.isArray(schema.type) ? schema.type : [schema.type];
    const matchesAny = allowedTypes.some((typeItem) => matchesPrimitiveType(value, typeItem));
    if (!matchesAny) {
      errors.push({
        path,
        message: `Tipo inválido: esperado ${allowedTypes.join(" | ")}.`,
      });
      return;
    }
  }

  if (Array.isArray(schema.enum)) {
    const matchesEnum = schema.enum.some((candidate) => deepEqual(value, candidate));
    if (!matchesEnum) {
      errors.push({
        path,
        message: "Valor deve corresponder a um dos valores permitidos em enum.",
      });
    }
  }

  if (typeof value === "number" && Number.isFinite(value)) {
    if (typeof schema.minimum === "number" && value < schema.minimum) {
      errors.push({
        path,
        message: `Valor ${value} é menor que o mínimo permitido (${schema.minimum}).`,
      });
    }
    if (typeof schema.maximum === "number" && value > schema.maximum) {
      errors.push({
        path,
        message: `Valor ${value} é maior que o máximo permitido (${schema.maximum}).`,
      });
    }
  }

  if (typeof value === "string") {
    if (typeof schema.minLength === "number" && value.length < schema.minLength) {
      errors.push({
        path,
        message: `Comprimento (${value.length}) é menor que minLength (${schema.minLength}).`,
      });
    }
    if (typeof schema.maxLength === "number" && value.length > schema.maxLength) {
      errors.push({
        path,
        message: `Comprimento (${value.length}) excede maxLength (${schema.maxLength}).`,
      });
    }
  }

  if (Array.isArray(value) && schema.items !== undefined) {
    if (Array.isArray(schema.items)) {
      for (let i = 0; i < schema.items.length && i < value.length; i++) {
        validateNode(
          value[i],
          schema.items[i],
          formatChildPath(path, i),
          depth + 1,
          maxDepth,
          errors,
        );
      }
    } else {
      for (let i = 0; i < value.length; i++) {
        validateNode(value[i], schema.items, formatChildPath(path, i), depth + 1, maxDepth, errors);
      }
    }
  }

  if (isPlainRecord(value)) {
    const properties = isPlainRecord(schema.properties) ? schema.properties : undefined;

    if (Array.isArray(schema.required)) {
      for (const reqKey of schema.required) {
        if (typeof reqKey !== "string") continue;
        if (!hasOwn(value, reqKey) || getOwnValue(value, reqKey) === undefined) {
          errors.push({
            path: formatChildPath(path, reqKey),
            message: `Campo obrigatório "${reqKey}" ausente.`,
          });
        }
      }
    }

    for (const key of Object.keys(value)) {
      const propValue = getOwnValue(value, key);
      if (properties && hasOwn(properties, key)) {
        validateNode(
          propValue,
          getOwnValue(properties as Record<string, unknown>, key),
          formatChildPath(path, key),
          depth + 1,
          maxDepth,
          errors,
        );
        continue;
      }

      if (schema.additionalProperties === false) {
        errors.push({
          path: formatChildPath(path, key),
          message: `Propriedade adicional "${key}" não é permitida.`,
        });
      } else if (isPlainRecord(schema.additionalProperties)) {
        validateNode(
          propValue,
          schema.additionalProperties,
          formatChildPath(path, key),
          depth + 1,
          maxDepth,
          errors,
        );
      }
    }
  }
}

/**
 * Validador declarativo leve (Nível 1 de segurança — zero `eval`, zero `Function`)
 * para payloads JSON contra um subconjunto pragmático de JSON Schema definido pelo plugin.
 */
export function validateAgainstJsonSchema(
  data: unknown,
  schema: Record<string, unknown> | JsonSchemaNode,
  options?: JsonSchemaValidationOptions,
): JsonSchemaValidationResult {
  const errors: JsonSchemaValidationIssue[] = [];
  const maxDepth =
    options?.maxDepth && options.maxDepth > 0 ? options.maxDepth : DEFAULT_MAX_DEPTH;

  validateNode(data, schema, "$", 0, maxDepth, errors);

  return {
    valid: errors.length === 0,
    errors,
  };
}
