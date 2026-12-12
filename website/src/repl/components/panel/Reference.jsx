import { memo, useEffect, useMemo, useState, Fragment } from 'react';

import { Textbox } from '@src/repl/components/panel/SettingsTab';
import { settingsMap, useSettings } from '@src/settings.mjs';
import { JsDoc } from '@src/docs/JsDoc';

export const Reference = memo(function Reference({ docs }) {
  const tagCounts = {};
  const ignoredTags = ['superdirt'];
  // const tagOptions = { all: `all (${docs.length})` };
  const tagOptions = { all: `all` };
  Object.entries(docs).forEach(([_, doc]) => {
    (doc.tags || ['untagged']).forEach((t) => {
      if (typeof t === 'string' && t && !ignoredTags.includes(t)) {
        tagCounts[t] = (tagCounts[t] || 0) + 1;
        //tagOptions[t] = `${t} (${tagCounts[t]})`;
        tagOptions[t] = t;
      }
    });
  });

  const [search, setSearch] = useState('');
  const [selectedFunction, setSelectedFunction] = useState(null);
  const { referenceTag } = useSettings();

  const toggleTag = (tag) => {
    if (referenceTag === tag) {
      setReferenceTag('all');
    } else {
      setReferenceTag(tag);
    }
  };

  const searchVisibleFunctions = useMemo(() => {
    return Object.entries(docs)
      .filter(([_, entry]) => {
        if (referenceTag && referenceTag !== 'all') {
          if (!(entry.tags || ['untagged']).includes(referenceTag)) {
            return false;
          }
        }
        if (!search) {
          return true;
        }
        const lowerCaseSearch = search.toLowerCase();
        return (
          (entry.allNames || entry.name).toLowerCase().includes(lowerCaseSearch) ||
          (entry.synonyms?.some((s) => s.toLowerCase().includes(lowerCaseSearch)) ?? false)
        );
      })
      .map(([_, entity]) => entity)
      .sort((a, b) => /* a.meta.filename.localeCompare(b.meta.filename) +  */ a.name.localeCompare(b.name));
  }, [search, referenceTag]);

  const detailVisibleFunctions = useMemo(() => {
    return searchVisibleFunctions.filter((x) => {
      if (referenceTag === null || referenceTag === 'all') {
        if (search) {
          return true;
        }
        return x.name === selectedFunction;
      } else {
        return true;
      }
    });
  }, [searchVisibleFunctions, selectedFunction, referenceTag]);

  const onSearchTagFilterClick = () => {
    setReferenceTag('all');
    setSelectedFunction(null);
  };

  useEffect(() => {
    if (selectedFunction) {
      const el = document.getElementById(`doc-${selectedFunction}`);
      const container = document.getElementById('reference-container');
      container.scrollTo(0, el.offsetTop);
    }
  }, [selectedFunction]);

  let setReferenceTag = (value) => settingsMap.setKey('referenceTag', value);

  return (
    <div className="flex h-full w-full overflow-hidden">
      <div className="h-full text-foreground flex flex-col w-1/3  border-r border-muted">
        {/* bg-background */}
        <div className="w-full flex">
          <Textbox
            className="w-full border-0 border-b border-muted"
            placeholder="Search..."
            value={search}
            onChange={(e) => {
              setSelectedFunction(null);
              setReferenceTag('all');
              setSearch(e);
            }}
          />
        </div>

        {/* <div className="flex shrink-0 flex-wrap w-full overflow-auto border-y border-muted">
          <ButtonGroup wrap value={referenceTag} onChange={setReferenceTag} items={tagOptions}></ButtonGroup>
        </div> */}
        {referenceTag && referenceTag !== 'all' && (
          <div className="w-72">
            <span
              className="text-foreground border border-muted border-t-0 border-l-0 px-1 py-0.5 my-2 cursor-pointer font-sans"
              onClick={onSearchTagFilterClick}
            >
              {referenceTag}
            </span>
          </div>
        )}
        <div className="h-full p-2 overflow-y-auto bg-opacity-50">
          {searchVisibleFunctions.map((entry, i) => (
            <Fragment key={`entry-${entry.name}`}>
              <a
                className={
                  'whitespace-nowrap cursor-pointer hover:opacity-50 text-ellipsis block' +
                  (entry.name === selectedFunction ? 'bg-lineHighlight font-bold' : '')
                }
                onClick={() => {
                  if (entry.name === selectedFunction) {
                    setSelectedFunction(null);
                  } else {
                    setSelectedFunction(entry.name);
                  }
                }}
              >
                {entry.name} {entry.synonyms && <small className="opacity-50">{entry.synonyms?.join(', ')}</small>}
              </a>{' '}
            </Fragment>
          ))}
        </div>
      </div>
      <div
        className="w-2/3 break-normal flex-col overflow-y-auto overflow-x-hidden p-2 flex relative"
        id="reference-container"
      >
        <div className="prose dark:prose-invert min-w-full px-1 text-sm">
          <h2>Reference</h2>
          <p className="font-sans text-md">
            This is the long list of functions you can use. Remember that you don't need to remember all of those and
            that you can already make music with a small set of functions!
          </p>
          <div>
            {/* <ButtonGroup wrap value={referenceTag} onChange={setReferenceTag} items={tagOptions}/>*/}
            {Object.entries(tagCounts)
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([t, count]) => (
                <span key={t}>
                  <a
                    className={[
                      'select-none text-white border border-muted px-1 py-0.5 my-2 cursor-pointer text-sm/8 no-underline font-sans',
                      `${referenceTag === t ? 'bg-muted text-foreground' : ''}`,
                    ].join(' ')}
                    onClick={() => toggleTag(t)}
                  >
                    {t}&nbsp;({count})
                  </a>{' '}
                </span>
              ))}
          </div>
          {detailVisibleFunctions.map((entry, i) => (
            <section key={i} className="font-sans">
              <div className="flex flex-row items-center mt-8 justify-between">
                <h3 className="font-mono my-0 pt-4" id={`doc-${entry.name}`}>
                  <a href={`/reference#${entry.longname}`}>{entry.name}</a>
                </h3>
                {entry.tags && (
                  <span className="ml-2 text-xs text-foreground border border-muted px-1 py-0.5">
                    {entry.tags.filter((t) => !ignoredTags.includes(t)).join(', ')}
                  </span>
                )}
              </div>
              <JsDoc entity={docs[entry.longname]} hideMiniRepl></JsDoc>
            </section>
          )) || <p className="font-sans">Search or select a tag to get started.</p>}
          {detailVisibleFunctions.length > 0 && <div className="h-screen" />}
        </div>
      </div>
    </div>
  );
});
