import jsdocJson from '@src/../../doc.json'; // doc.json is built with `npm run jsdoc-json`
import { highlightCodeSnippet } from 'highlightCodeSnippet.mts';

const isValid = (entity) => {
  const isPublic = entity.access !== 'private';
  const isSuperdirtOnly = entity.tags?.includes('superdirt') && !entity.tags?.includes('superdough');
  return isPublic && entity.name && !entity.name.startsWith('_') && !!entity.description && !isSuperdirtOnly;
};

export type JsDocEntity = {
  longname: string;
  description: string;
  synonyms_text: string;
  params: { name: string }[];
  returns: { description: string }[];
  examples: string[];
  syntaxHtml: string;
  paramsHtml: string[];
  returnsHtml: string;
  examplesHtml: string[];
};
/**
 * computed onced during build time
 */
export const docs: Record<string, JsDocEntity> = await (async () => {
  const seen = new Set(); // avoid repetition
  let functions = {};
  for (const entity of jsdocJson.docs) {
    if (!isValid(entity)) continue;
    if (!entity.name || seen.has(entity.name)) continue;

    // jsdoc also uses "tags" for when you use @something in the comments and it doesn't know what
    // @something is. We only want data from comments like `@tags superdough` here.
    // If nothing is specified, we default to "untagged" for debugging
    entity.tags = entity.tags?.filter((t) => t && typeof t === 'string') || ['untagged'];

    const synonyms = entity.synonyms || [];
    let names = [entity.name];
    seen.add(entity.name);
    for (const s of synonyms) {
      if (!s || seen.has(s)) continue;
      names.push(s);
      seen.add(s);
    }
    entity['allNames'] = names.join(' ');
    entity['synonyms'] = names.slice(1);
    entity['syntaxHtml'] = await syntaxHtmlFromJsDocEntity(entity);
    entity['paramsHtml'] = await paramsHtmlFromJsDocEntity(entity);
    entity['returnsHtml'] = await returnsHtmlFromJsDocEntity(entity);
    entity['examplesHtml'] = await examplesHtmlFromJsDocEntity(entity);
    functions[entity.longname] = entity;
  }
  //functions.sort((a, b) => /* a.meta.filename.localeCompare(b.meta.filename) +  */ a.name.localeCompare(b.name));
  return functions;
})();

async function syntaxHtmlFromJsDocEntity(entity) {
  const code = [entity.name, ...(entity.synonyms ?? [])]
    .map((entityName) => {
      const params =
        entity.params
          ?.filter(({ name }) => !name.includes('.'))
          ?.map(({ name }) => name)
          ?.join(', ') ?? '';
      if (entity.kind === 'function' || entity.kind === 'member') {
        if (entity.memberof) {
          return `${entity.memberof[0].toLowerCase()}${entity.memberof.slice(1)}.${entityName}(${params})`;
        } else {
          return `${entityName}(${params})`;
        }
      } else if (entity.kind === 'class') {
        return `new ${entityName}(${params})`;
      } else if (entity.kind === 'constant') {
        return `${entityName}`;
      } else if (entity.kind === 'typedef') {
        return `${entityName[0].toLowerCase()}${entityName.slice(1)}`;
      } else {
        console.log(`kind not supported:${entity.kind} for ${entity.name}`);
        return `${entityName}`;
      }
    })
    .join('\n');
  return highlightCodeSnippet(code);
}

async function paramsHtmlFromJsDocEntity(entity) {
  return await Promise.all(
    entity.params?.map((param) => {
      const objParamSeperator = param.name.indexOf('.');
      const isObjectParam = objParamSeperator !== -1;
      const nameString = isObjectParam ? param.name.substring(objParamSeperator + 1) : param.name;
      const defaultValueString = param.defaultvalue ? ` = ${param.defaultvalue}` : '';
      return highlightCodeSnippet(`${nameString} : ${param.type?.names?.join(' | ')}${defaultValueString}`);
    }) ?? [],
  );
}

async function returnsHtmlFromJsDocEntity(entity) {
  const types = entity.returns?.flatMap(({ type }) => type.names) ?? [];
  return highlightCodeSnippet(types.join(' | '));
}

async function examplesHtmlFromJsDocEntity(entity) {
  return await Promise.all(entity?.examples?.map(highlightCodeSnippet) ?? []);
}
