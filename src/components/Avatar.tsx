import { DEMO_ACCOUNTS, type DemoUser } from '../features/demo/demoAuth';

export function accountName(user: DemoUser) {
  const sample = DEMO_ACCOUNTS.find(account => account.id === user.id);
  return user.name === sample?.name ? user.name.replace(/^Sample /, '').replace(/ \(demo\)$/, '') : user.name;
}

export function Avatar({user}: {user: DemoUser}) {
  const initials = accountName(user).split(/[\s/]+/).slice(0, 2).map(word => Array.from(word)[0]).join('');
  return <span className="profile-avatar" aria-hidden="true">{user.avatar ? <img src={user.avatar} alt="" /> : initials}</span>;
}
