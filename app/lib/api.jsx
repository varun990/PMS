const baseURL = process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:5000";

async function request(method, path, data) {
  const token =
    typeof window !== "undefined" ? localStorage.getItem("token") : null;
  const response = await fetch(`${baseURL}${path}`, {
    method,
    cache: "no-store",
    headers: {
      ...(data ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(data ? { body: JSON.stringify(data) } : {}),
  });
  const responseData = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw Object.assign(new Error(responseData.message || "Request failed"), {
      response: { status: response.status, data: responseData },
    });
  }

  return { data: responseData };
}

const API = {
  get: (path) => request("GET", path),
  post: (path, data) => request("POST", path, data),
  patch: (path, data) => request("PATCH", path, data),
  put: (path, data) => request("PUT", path, data),
  delete: (path) => request("DELETE", path),
};

export default API;