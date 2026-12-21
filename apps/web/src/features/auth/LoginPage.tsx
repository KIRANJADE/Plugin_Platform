import { zodResolver } from '@hookform/resolvers/zod';
import VisibilityOffOutlinedIcon from '@mui/icons-material/VisibilityOffOutlined';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { ApiError } from '../../shared/api/http';
import { useAuthStore } from './authStore';
import { loginSchema } from './loginSchema';
import type { LoginValues } from './loginSchema';
import { useSession } from './SessionContext';
import styles from './LoginPage.module.scss';

function messageFor(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) return 'Invalid username or password.';
    if (error.status === 429) return 'Too many attempts. Wait a minute and try again.';
    if (error.code === 'NETWORK_ERROR') return error.message;
  }
  return 'Could not sign in. Please try again.';
}

/** Where to go after signing in: the page the user wanted, if it is a safe in-app path. */
function destination(state: unknown): string {
  const from = (state as { from?: unknown } | null)?.from;
  return typeof from === 'string' && from.startsWith('/') && !from.startsWith('//') && from !== '/login' ? from : '/';
}

export function LoginPage(): React.JSX.Element {
  const session = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const status = useAuthStore((s) => s.status);
  const [showPassword, setShowPassword] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    mode: 'onTouched',
    defaultValues: { username: '', password: '', remember: false },
  });

  if (status === 'signedIn') return <Navigate to={destination(location.state)} replace />;

  const onSubmit = async (values: LoginValues): Promise<void> => {
    setFormError(null);
    try {
      await session.login({ username: values.username.trim(), password: values.password, remember: values.remember });
      navigate(destination(location.state), { replace: true });
    } catch (error) {
      setFormError(messageFor(error));
    }
  };

  return (
    <main className={styles['page']}>
      <section className={styles['card']} aria-labelledby="login-title">
        <div className={styles['glow']} aria-hidden="true" />
        <div className={styles['head']}>
          <span className={styles['logo']} aria-hidden="true" />
          <h1 id="login-title" className={styles['title']}>
            Plugin Platform
          </h1>
          <p className={styles['subtitle']}>Please enter your details to sign in</p>
        </div>

        <form className={styles['form']} onSubmit={(event) => void handleSubmit(onSubmit)(event)} noValidate>
          {formError && (
            <p role="alert" className={styles['formError']}>
              {formError}
            </p>
          )}

          <div className={styles['field']}>
            <label htmlFor="username">Username</label>
            <input
              id="username"
              type="text"
              autoComplete="username"
              placeholder="Admin"
              aria-invalid={errors.username ? 'true' : 'false'}
              aria-describedby={errors.username ? 'username-error' : undefined}
              {...register('username')}
            />
            {errors.username && (
              <p id="username-error" className={styles['error']}>
                {errors.username.message}
              </p>
            )}
          </div>

          <div className={styles['field']}>
            <label htmlFor="password">Password</label>
            <div className={styles['passwordBox']}>
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="Admin@1234"
                aria-invalid={errors.password ? 'true' : 'false'}
                aria-describedby={errors.password ? 'password-error' : undefined}
                {...register('password')}
              />
              <button
                type="button"
                className={styles['eye']}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                onClick={() => setShowPassword((v) => !v)}
              >
                {showPassword ? (
                  <VisibilityOutlinedIcon fontSize="small" />
                ) : (
                  <VisibilityOffOutlinedIcon fontSize="small" />
                )}
              </button>
            </div>
            {errors.password && (
              <p id="password-error" className={styles['error']}>
                {errors.password.message}
              </p>
            )}
          </div>

          <label className={styles['remember']}>
            <input type="checkbox" {...register('remember')} />
            <span>Remember me</span>
          </label>

          <button type="submit" className={styles['submit']} disabled={isSubmitting}>
            {isSubmitting ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
      </section>
    </main>
  );
}
