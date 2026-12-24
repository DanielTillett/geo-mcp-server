import axios from 'axios';

axios.defaults.adapter = async config => {
  const { url, params } = config;
  if (url === '/esummary.fcgi') return { config, data: { result: { uids: [] } } };
  if (params.term === 'bad') return { config, data: '<html>error</html>' };
  return { config, data: { esearchresult: { count: '1', idlist: ['10'] } } };
};
