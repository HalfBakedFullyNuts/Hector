/**
 * Authentication Service
 * Handles all authentication-related API calls
 */

import { apiClient } from './apiClient';
import { API_ENDPOINTS } from '../config/api';
import type {
  LoginRequest,
  LoginResponse,
  RegisterRequest,
  RegisterResponse,
  UpdateProfileRequest,
  User,
} from '../types/auth';

export const authService = {
  /**
   * Login with email and password
   */
  async login(credentials: LoginRequest): Promise<LoginResponse> {
    // FastAPI OAuth2 expects form data
    const formData = new URLSearchParams();
    formData.append('username', credentials.email);
    formData.append('password', credentials.password);

    const response = await apiClient.post<LoginResponse>(
      API_ENDPOINTS.LOGIN,
      formData,
      {
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
      }
    );

    // Store tokens
    localStorage.setItem('access_token', response.data.access_token);
    localStorage.setItem('refresh_token', response.data.refresh_token);

    return response.data;
  },

  /**
   * Register new user
   */
  async register(userData: RegisterRequest): Promise<RegisterResponse> {
    const response = await apiClient.post<RegisterResponse>(
      API_ENDPOINTS.REGISTER,
      userData
    );
    return response.data;
  },

  /**
   * Get current user profile
   */
  async getCurrentUser(): Promise<User> {
    const response = await apiClient.get<User>(API_ENDPOINTS.ME);
    return response.data;
  },

  /**
   * Logout - best-effort server-side revoke, then always clear tokens locally.
   * Stays synchronous for callers; network/401 errors are swallowed.
   */
  logout(): void {
    const accessToken = localStorage.getItem('access_token');
    const refreshToken = localStorage.getItem('refresh_token');
    if (accessToken) {
      try {
        void Promise.resolve(
          apiClient.post(
            API_ENDPOINTS.LOGOUT,
            refreshToken ? { refresh_token: refreshToken } : {},
            {
              // explicit header: local tokens are cleared right below
              headers: { Authorization: `Bearer ${accessToken}` },
              // never reject on 401 so the refresh interceptor cannot redirect
              validateStatus: () => true,
            }
          )
        ).catch(() => undefined);
      } catch {
        // best-effort only
      }
    }
    localStorage.removeItem('access_token');
    localStorage.removeItem('refresh_token');
  },

  /** PATCH /auth/me: owner city and optional coordinates */
  async updateProfile(data: UpdateProfileRequest): Promise<User> {
    const response = await apiClient.patch<User>(API_ENDPOINTS.ME, data);
    return response.data;
  },

  /**
   * Check if user is authenticated
   */
  isAuthenticated(): boolean {
    return !!localStorage.getItem('access_token');
  },

  /**
   * Get access token
   */
  getAccessToken(): string | null {
    return localStorage.getItem('access_token');
  },

  /** T-1008: always-200 request for a reset email */
  async forgotPassword(email: string): Promise<{ message: string; dev_token?: string }> {
    const response = await apiClient.post('/auth/forgot-password', { email });
    return response.data;
  },

  /** T-1008: consume token and set new password */
  async resetPassword(token: string, newPassword: string): Promise<{ message: string }> {
    const response = await apiClient.post('/auth/reset-password', {
      token,
      new_password: newPassword,
    });
    return response.data;
  },

  /** T-1004: store optional owner coordinates */
  async updateMyLocation(latitude: number, longitude: number): Promise<User> {
    const response = await apiClient.patch<User>(API_ENDPOINTS.ME, {
      latitude,
      longitude,
    });
    return response.data;
  },
};

export default authService;
