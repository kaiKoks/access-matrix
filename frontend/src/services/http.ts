export const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:3000/api').replace(/\/$/, '');

export async function handleApiResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let errorMessage = `HTTP ${res.status} (${res.statusText})`;
    try {
      const errBody = await res.json();
      if (errBody?.message) {
        errorMessage = Array.isArray(errBody.message)
          ? errBody.message.join('; ')
          : String(errBody.message);
      }
    } catch {
      // Игнорируем ошибку парсинга JSON при нестандартном ответе
    }
    throw new ApiError(res.status, errorMessage);
  }
  return (await res.json()) as T;
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
