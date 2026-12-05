export const API_URL =
  import.meta.env.VITE_API_URL || 'https://studyflow-vsu.onrender.com';

export function getAuthHeaders() {
  const token = localStorage.getItem('studyflow_token');
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {})
  };
}
