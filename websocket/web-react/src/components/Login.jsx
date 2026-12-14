// web-react/src/components/Login.jsx
// Écran de connexion/création de compte affiché quand aucun utilisateur n'est connecté.
// Utilise ToastStack (common.jsx) ; App.jsx fournit les états du formulaire.
import { ToastStack } from './common.jsx';

export function Login({ draftUser, setDraftUser, draftPassword, setDraftPassword, authMode, setAuthMode, loginError, onSubmit, toasts }) {
  return (
    <main className="login-page">
      <form className="login-card" onSubmit={onSubmit}>
        <div className="brand-mark">P</div>
        <p className="eyebrow">MESSAGERIE EN TEMPS RÉEL</p>
        <h1>Vos conversations,<br /><span>en mouvement.</span></h1>
        <p className="login-description">Échangez en direct, en privé ou avec vos groupes.</p>
        <label htmlFor="username">Nom d’utilisateur</label>
        <input id="username" value={draftUser} onChange={(event) => setDraftUser(event.target.value)} placeholder="Alice, Brian ou Michel" autoComplete="username" required />
        <label htmlFor="password">Mot de passe</label>
        <input id="password" type="password" value={draftPassword} onChange={(event) => setDraftPassword(event.target.value)} autoComplete={authMode === 'create' ? 'new-password' : 'current-password'} required />
        <button className="button button-primary login-submit" type="submit">{authMode === 'create' ? 'Créer un compte' : 'Se connecter'} <span>↗</span></button>
        <button type="button" className="auth-mode-toggle" onClick={() => { setAuthMode((mode) => mode === 'login' ? 'create' : 'login'); setLoginError(''); }}>
          {authMode === 'create' ? 'Déjà un compte ? Se connecter' : 'Créer un compte'}
        </button>
        {loginError && <p className="login-error">{loginError}</p>}
      </form>
      <ToastStack toasts={toasts} />
    </main>
  );
}
