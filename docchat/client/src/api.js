import axios from 'axios';

let accessToken = null;
export const setToken = (t) => {
  accessToken = t;
};
export const getToken = () => accessToken;

const api = axios.create({
  baseURL: `${import.meta.env.VITE_API_URL || ''}/api`,
  withCredentials: true,
});

api.interceptors.request.use((config) => {
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`;
  return config;
});

// On a 401, silently get a new access token with the refresh cookie and retry once.
let refreshing = null;
api.interceptors.response.use(
  (res) => res,
  async (error) => {
    const { config, response } = error;
    const isAuthCall = config?.url?.startsWith('/auth/');
    if (response?.status === 401 && !config._retry && !isAuthCall) {
      config._retry = true;
      refreshing ??= api
        .post('/auth/refresh')
        .then((r) => {
          setToken(r.data.accessToken);
          return r.data.accessToken;
        })
        .finally(() => {
          refreshing = null;
        });
      try {
        await refreshing;
        return api(config);
      } catch {
        setToken(null);
      }
    }
    return Promise.reject(error);
  }
);

export const errMsg = (e) => e.response?.data?.message || 'Something went wrong';
export default api;
