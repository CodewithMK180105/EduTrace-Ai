'use client';
import { useAuth } from '@/context/AuthContext';
import { Access, Stats, useResource } from '@/components/ui/Workspace';
import { Button } from '@/components/ui/Button';
import { LogOut } from 'lucide-react';

function Account() {
  const { user, logout } = useAuth();
  const { data } = useResource('/auth/me');
  const account = data?.user || user;
  return (
    <div className="narrow">
      <div className="eyebrow">My profile</div>
      <div className="between page-header">
        <div>
          <h1 className="page-title">{account.name}</h1>
          <p>{account.email}</p>
        </div>
        <Button variant="outline" onClick={logout}>
          <LogOut size={16} />
          Sign out
        </Button>
      </div>
      <Stats user={account} profile />
      <h2>Account details</h2>
      <div className="list-row">
        Account type<strong>{account.role}</strong>
      </div>
      {account.createdAt && (
        <div className="list-row">
          Member since<strong>{new Date(account.createdAt).toLocaleDateString()}</strong>
        </div>
      )}
      {!!account.redeemedItems?.length && (
        <>
          <h2>Reward history</h2>
          {account.redeemedItems.map((r) => (
            <div key={r._id} className="list-row">
              {r.itemId?.name || 'Reward'}
              <small>{r.coinsSpent} coins</small>
            </div>
          ))}
        </>
      )}
    </div>
  );
}
export default function Profile() {
  return (
    <Access>
      <Account />
    </Access>
  );
}
