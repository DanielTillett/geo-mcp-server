import axios from 'axios';

axios.defaults.adapter = async config => {
  const { url, params } = config;
  if (url === '/esearch.fcgi' && /^(field|phrase)-(0|1)$/.test(params.term)) {
    const [kind, count] = params.term.split('-');
    const diagnostic = kind === 'field' ? 'fieldsnotfound' : 'phrasesnotfound';
    return { config, data: { esearchresult: {
      count, idlist: count === '1' ? ['10'] : [], errorlist: { [diagnostic]: ['unmatched'] },
    } } };
  }
  if (params.term === 'short') return { config, data: { esearchresult: { count: '3', idlist: [] } } };
  if (url === '/esummary.fcgi') return { config, data: { result: { uids: [] } } };
  if (params.term === 'bad') return { config, data: '<html>error</html>' };
  return { config, data: { esearchresult: { count: '1', idlist: ['10'] } } };
};
