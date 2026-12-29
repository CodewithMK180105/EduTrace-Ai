'use client';
import { useState } from 'react';
import { Coins, Gift, Lock, Ticket } from 'lucide-react';
import { toast } from 'sonner';
import { useCoins } from '@/context/CoinsContext';
import { Button, Loader } from '@/components/ui/Button';
import { useInterface } from '@/components/ui/Interface';
import { Access, useResource } from '@/components/ui/Workspace';
import api from '@/lib/api';

function Shop() {
  const { coins, updateCoins } = useCoins();
  const { ask } = useInterface();
  const { data, error } = useResource('/store/items');
  const [busy, setBusy] = useState(null);
  async function redeem(item) {
    if (
      !(await ask({
        title: 'Redeem reward?',
        text: 'Spend ' + item.cost + ' coins on ' + item.name + '?',
        action: 'Redeem',
      }))
    )
      return;
    setBusy(item._id);
    try {
      const res = await api.post('/store/redeem', { itemId: item._id });
      updateCoins(res.data.remainingCoins);
      toast.success('Unlocked ' + item.name);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not redeem this reward.');
    } finally {
      setBusy(null);
    }
  }
  return (
    <div className="narrow">
      <div className="between page-header">
        <div>
          <div className="eyebrow">
            <Gift size={17} /> Study rewards
          </div>
          <h1 className="page-title">Rewards</h1>
          <p>Use coins earned from assessments.</p>
        </div>
        <div className="balance">
          <Coins />
          {coins} coins
        </div>
      </div>
      {error ? (
        <p role="alert">{error}</p>
      ) : !data ? (
        <Loader />
      ) : !data.items.length ? (
        <p className="empty">No rewards available right now.</p>
      ) : (
        data.items.map((item) => (
          <div className="list-row" key={item._id}>
            <Ticket />
            <div>
              <h3>{item.name}</h3>
              <p>{item.description}</p>
            </div>
            <Button
              variant={coins < item.cost ? 'outline' : 'default'}
              disabled={coins < item.cost || !!busy}
              busy={busy === item._id}
              onClick={() => redeem(item)}
            >
              {coins < item.cost ? <Lock size={16} /> : <Coins size={16} />}
              {item.cost} coins
            </Button>
          </div>
        ))
      )}
    </div>
  );
}
export default function Store() {
  return (
    <Access>
      <Shop />
    </Access>
  );
}
