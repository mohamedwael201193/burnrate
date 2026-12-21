import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Text, Heading, Button, Stack, Badge, Textfield, Form, FormSection, FormFooter, Label } from '@forge/react';
import { invoke } from '@forge/bridge';

const App = () => {
  const [data, setData] = useState(null);
  const [budget, setBudget] = useState('');
  const refresh = () => invoke('getLedger').then(setData);
  useEffect(() => { refresh(); }, []);
  if (!data) return <Text>Loading Burnrate…</Text>;
  const color = data.verdict === 'over' ? 'removed' : data.verdict === 'at-risk' ? 'inprogress' : 'success';
  return (
    <Stack space="space.150">
      <Heading size="medium">Burnrate — AI budget for {data.issueKey}</Heading>
      <Badge appearance={color}>{data.verdict.toUpperCase()}</Badge>
      <Text>Spent ${data.spentUsd.toFixed(2)} of ${data.budgetUsd.toFixed(2)} · reserved ${data.reservedUsd.toFixed(2)} · remaining ${data.remainingUsd.toFixed(2)} · {data.tokens.toLocaleString()} tokens · {data.sessions} session(s)</Text>
      {data.verdict === 'over' && <Text>This issue cannot move to Done until a human approves a budget increase below.</Text>}
      {(data.increaseRequests || []).filter((r) => r.status === 'pending').map((r) => (
        <Stack key={r.id} space="space.050">
          <Text>Agent requested +${r.amountUsd}: {r.reason || 'no reason given'}</Text>
          <Button appearance="primary" onClick={() => invoke('approve', { id: r.id }).then(refresh)}>Approve +${r.amountUsd} (turns green)</Button>
        </Stack>
      ))}
      <Form onSubmit={() => invoke('setBudget', { budgetUsd: Number(budget) }).then(refresh)}>
        <FormSection>
          <Label labelFor="budget">Budget (USD)</Label>
          <Textfield id="budget" name="budget" type="number" value={budget} onChange={(e) => setBudget(e.target.value)} placeholder={String(data.budgetUsd)} />
        </FormSection>
        <FormFooter><Button appearance="primary" type="submit">Set budget</Button></FormFooter>
      </Form>
      {(data.events || []).slice().reverse().map((e, i) => (
        <Text key={i}>{e.at} · {e.kind || 'spend'} {e.deltaUsd != null ? `$${e.deltaUsd}` : `$${e.amountUsd || ''}`} {e.model || ''}</Text>
      ))}
    </Stack>
  );
};
ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
