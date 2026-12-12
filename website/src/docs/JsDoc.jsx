import { MiniRepl } from './MiniRepl';

/**
 *
 * @param {object} arguments
 * @param {number} [arguments.h] Adds a heading (like 3 for h3). Deprecated, add the heading in MDX instead.
 * @returns
 */
export function JsDoc({ entity, h = undefined, hideDescription, punchcard, canvasHeight, hideMiniRepl }) {
  const item = entity;
  if (!item) {
    console.warn(`JsDoc not found`);
    return <div className="bg-red-500">Could not load docs</div>;
  }
  const name = entity.name;
  const CustomHeading = h ? `h${h}` : undefined;
  const description = parseAndReplaceLink(item.description ?? '');

  return (
    <>
      {!!h && <CustomHeading id={name}>{item.longname}</CustomHeading>}
      {!hideDescription && (
        <>
          {!!item.synonyms_text && (
            <span>
              Synonyms: <code>{item.synonyms_text}</code>
            </span>
          )}
          <div dangerouslySetInnerHTML={{ __html: description }} />
        </>
      )}
      <h4>Syntax</h4>
      <div dangerouslySetInnerHTML={{ __html: item.syntaxHtml }} />
      {item.params && item.params.length > 0 && <h4>Arguments</h4>}
      <dl>
        {item.params
          ?.filter((param) => !param.name.includes('.'))
          ?.map((param, i) => {
            const subParameters = item.params.flatMap((p, i) =>
              p.name.startsWith(`${param.name}.`) ? [paramtoHtml(p, item.paramsHtml[i])] : [],
            );

            return <>{paramtoHtml(param, item.paramsHtml[i], subParameters)}</>;
          })}
      </dl>
      {item.returns && (
        <>
          <h4>Returns</h4>
          <dl>
            <dt>{<span dangerouslySetInnerHTML={{ __html: item.returnsHtml }} className={'inline'} />}</dt>
            <dd>
              {item.returns
                .map((returnValue) => {
                  const description = returnValue.description ? removeHtmlTags(returnValue.description) : '';
                  return `${description}`;
                })
                .join(' ')}
            </dd>
          </dl>
        </>
      )}

      {item.examples?.length ? (
        <>
          <h4>Examples</h4>
          <div className="space-y-2">
            {item.examples?.map((example, k) => {
              const key = `${item.longname}_example_${k}`;
              return hideMiniRepl ? (
                <div dangerouslySetInnerHTML={{ __html: item.examplesHtml[k] }}></div>
              ) : (
                <MiniRepl tune={example} key={key} {...{ punchcard, canvasHeight }} />
              );
            })}
          </div>
        </>
      ) : (
        <div />
      )}
    </>
  );
}

/**
 * Replaces the jsDocs link with something else.
 * @param {string} string
 * @param {(name:string,longname: string) => string} [replaceWith]
 */
export const parseAndReplaceLink = (string, replaceWith = undefined) => {
  const jsDocsLinkRegex = /\{@link ([a-zA-Z\.#]+)\}/g;
  const fun = replaceWith ?? ((name, longname) => `<a target="_blank" href="/reference#${longname}">${name}</a>`);

  return string
    .replaceAll(/<a href="https:\/\//g, `<a target="_blank" href="https://`)
    .replaceAll(jsDocsLinkRegex, (_, longname) => {
      const name = [...longname.matchAll(/[a-zA-Z]+[\.#]([a-zA-Z]+)/g)].at(0)?.at(1); //take the string after . or #
      return fun(name ?? longname, longname);
    });
};

const paramtoHtml = (param, html, content = undefined) => {
  const optional = param.optional ? <span className="text-xs font-normal italic">(optional)</span> : <></>;
  return (
    <>
      <dt key={`${param.name}_t`}>
        {<span dangerouslySetInnerHTML={{ __html: html }} className={'inline'} />}
        {optional}
      </dt>
      <dd key={`${param.name}_d`}>
        {param.description ? removeHtmlTags(param.description) : ''}
        {content ? <dl>{content}</dl> : ''}
      </dd>
    </>
  );
};

const removeHtmlTags = (string) => string.replace(/(<([^>]+)>)/gi, '');
