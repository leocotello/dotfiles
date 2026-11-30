"use client";

import { useState, useTransition } from "react";

import {
  Button,
  Field,
  Input,
  ResponsiveDialog,
  ResponsiveDialogBody,
  ResponsiveDialogClose,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogFooter,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
  ResponsiveDialogTrigger,
  Switch,
  Textarea,
} from "@/components/ui";
import type { MutationResult } from "@/lib/indices/types";
import { COLLECTION_DESCRIPTION_MAX, COLLECTION_NAME_MAX } from "@/lib/social/schemas";

export interface CollectionFormValues {
  name: string;
  description: string;
  isPublic: boolean;
}

export interface CollectionFormDialogProps {
  trigger: React.ReactElement;
  title: string;
  description: string;
  submitLabel: string;
  initial: CollectionFormValues;
  /** Runs the server action; on success the dialog closes. */
  onSubmit: (values: CollectionFormValues) => Promise<MutationResult<object>>;
}

/**
 * Name, description and visibility of a collection in a dialog (a drawer on phones). Used for
 * "New collection" and for editing one; field errors from the server show under their field.
 */
export function CollectionFormDialog({
  trigger,
  title,
  description,
  submitLabel,
  initial,
  onSubmit,
}: CollectionFormDialogProps) {
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [pending, startTransition] = useTransition();

  function onOpenChange(next: boolean) {
    setOpen(next);
    if (next) {
      setValues(initial);
      setErrors({});
    }
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!values.name.trim()) {
      setErrors({ name: "Give the collection a name." });
      return;
    }
    startTransition(async () => {
      const result = await onSubmit(values);
      if (result.ok) {
        setOpen(false);
        return;
      }
      const fields = result.fieldErrors ?? {};
      const first = (key: string) => {
        const value = (fields as Record<string, string[] | string | undefined>)[key];
        return Array.isArray(value) ? value[0] : value;
      };
      setErrors({
        name: first("name"),
        description: first("description"),
        form: first("name") || first("description") ? undefined : result.error,
      });
    });
  }

  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogTrigger asChild>{trigger}</ResponsiveDialogTrigger>
      <ResponsiveDialogContent size="sm">
        <form onSubmit={submit} noValidate className="flex min-h-0 flex-col">
          <ResponsiveDialogHeader>
            <ResponsiveDialogTitle>{title}</ResponsiveDialogTitle>
            <ResponsiveDialogDescription>{description}</ResponsiveDialogDescription>
          </ResponsiveDialogHeader>
          <ResponsiveDialogBody className="flex flex-col gap-5">
            <Field label="Name" error={errors.name}>
              <Input
                name="name"
                autoComplete="off"
                maxLength={COLLECTION_NAME_MAX}
                placeholder="My AI thesis"
                value={values.name}
                onChange={(event) => setValues({ ...values, name: event.target.value })}
              />
            </Field>
            <Field label="Description" optional error={errors.description}>
              <Textarea
                name="description"
                rows={3}
                autoGrow
                maxRows={6}
                maxLength={COLLECTION_DESCRIPTION_MAX}
                showCount
                placeholder="What ties these indices together?"
                value={values.description}
                onChange={(event) => setValues({ ...values, description: event.target.value })}
              />
            </Field>
            <Switch
              label="Public collection"
              description="Anyone with the link can see it, and the public indices in it. Private collections are visible only to you."
              checked={values.isPublic}
              onCheckedChange={(checked) => setValues({ ...values, isPublic: checked })}
            />
            {errors.form ? (
              <p role="alert" className="text-sm text-loss">
                {errors.form}
              </p>
            ) : null}
          </ResponsiveDialogBody>
          <ResponsiveDialogFooter>
            <ResponsiveDialogClose asChild>
              <Button type="button" variant="ghost">
                Cancel
              </Button>
            </ResponsiveDialogClose>
            <Button type="submit" loading={pending}>
              {submitLabel}
            </Button>
          </ResponsiveDialogFooter>
        </form>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}
