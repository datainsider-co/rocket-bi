import type { ReactNode } from 'react';
import { Typography } from 'antd';

const CREATE_HINT = (
  <>
    Your dashboard listing is empty
    <br />
    Click New to create a folder or dashboard
  </>
);

/** v1 `MyDataEmpty`: fills the space of the table it replaces, on the panel color, with the hint centered. */
export function EmptyListing({ text = CREATE_HINT }: { text?: ReactNode }) {
  return (
    <div className="flex min-h-[240px] flex-1 flex-col items-center justify-center rounded bg-[color:var(--secondary)]">
      <img src="/directory/empty_data.svg" alt="" width={200} height={140} className="mb-4" />
      <Typography.Text type="secondary" className="text-center">
        {text}
      </Typography.Text>
    </div>
  );
}
