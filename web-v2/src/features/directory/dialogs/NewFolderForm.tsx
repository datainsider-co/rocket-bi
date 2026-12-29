import { useEffect } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Button, Form, Input, Typography } from 'antd';
import { useForm } from 'react-hook-form';
import { FormField } from '@/shared/form/FormField';
import { nameSchema, type NameForm } from '../directory.utils';

interface NewFolderFormProps {
  parentName: string;
  isSubmitting: boolean;
  /** The server's message of the last try. */
  error: string | undefined;
  onSubmit: (name: string) => void;
  onCancel: () => void;
}

/** Names a new folder in place of the folder list, since a `NameModal` here would be a dialog on a dialog. */
export function NewFolderForm({ parentName, isSubmitting, error, onSubmit, onCancel }: NewFolderFormProps) {
  const { control, handleSubmit, setFocus } = useForm<NameForm>({ resolver: zodResolver(nameSchema), defaultValues: { name: '' } });
  const submit = handleSubmit(values => onSubmit(values.name));

  useEffect(() => setFocus('name'), [setFocus]);

  return (
    <>
      <div className="mb-2 flex items-center gap-2">
        <Button type="text" size="small" aria-label="Back to folders" disabled={isSubmitting} icon={<i className="di-icon-arrow-left" />} onClick={onCancel} />
        <Typography.Text>{`Create a new folder in ${parentName}`}</Typography.Text>
      </div>
      <Form layout="vertical" component={false}>
        <div className="flex items-start gap-2">
          <FormField
            control={control}
            name="name"
            className="flex-1"
            render={field => <Input {...field} aria-label="Folder name" placeholder="Type folder name" onPressEnter={() => void submit()} />}
          />
          <Button type="primary" loading={isSubmitting} onClick={() => void submit()}>
            Create
          </Button>
        </div>
      </Form>
      {error && <Alert type="error" showIcon title={error} />}
    </>
  );
}
