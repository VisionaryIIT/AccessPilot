import axios from "axios";
localStorage.workspace ||= crypto.randomUUID();
export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "/api",
  withCredentials: true,
  timeout: 30000,
});
api.interceptors.request.use((c) => {
  c.headers.Authorization = "Bearer " + localStorage.workspace;
  return c;
});
api.interceptors.response.use(
  (r) => r,
  (e) => {
    if (
      e.response?.status === 401 &&
      sessionStorage.signedIn &&
      !e.config.url.startsWith("/auth/")
    ) {
      sessionStorage.removeItem("signedIn");
      location.assign("/login");
    }
    return Promise.reject(e);
  },
);
export const message = (e) =>
  e.response?.data?.error || "Unable to reach AccessPilot. Please retry.";
export const date = (d) =>
  new Date(d).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
