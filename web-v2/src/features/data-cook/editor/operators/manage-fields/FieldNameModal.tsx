import { useRef, useState } from 'react';
import { Form, Input, type InputRef } from 'antd';
import { HeaderDialog } from '@/shared/dialogs/HeaderDialog';
import { fieldNameError } from '../manageFields.utils';

interface FieldNameModalProps {
  initialName: string;
  /** The names of the other fields: a name is used once. */
  otherNames: readonly string[];
  onSubmit: (name: string) => void;
  onCancel: () => void;
}

/** v1 `ManageNormalField`: a field's new name. */
export function FieldNameModal({ initialName, otherNames, onSubmit, onCancel }: FieldNameModalProps) {
  const [name, setName] = useState(initialName);
  const [error, setError] = useState<string>();
  const input = useRef<InputRef>(null);
  const submit = () => {
    const invalid = fieldNameError(name, otherNames);
    if (invalid) setError(invalid);
    else onSubmit(name);
  };
  return (
    <HeaderDialog title="Edit Field" actionName="Save" width={400} grey onOpened={() => input.current?.focus()} onSubmit={submit} onCancel={onCancel}>
      <div className="header-dialog__panel">
        <Form layout="vertical" component={false}>
          <Form.Item label="Field name" validateStatus={error ? 'error' : undefined} help={error}>
            <Input
              ref={input}
              value={name}
              placeholder="Field name"
              onChange={event => {
                setName(event.target.value);
                setError(undefined);
              }}
              onPressEnter={submit}
            />
          </Form.Item>
        </Form>
      </div>
    </HeaderDialog>
  );
}
