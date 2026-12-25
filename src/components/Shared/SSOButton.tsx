import React from 'react';

import { Button } from '../ui';

type SSOButtonProps = {
  onClick: () => void;
  icon: React.ReactNode;
  text: string;
  disabled?: boolean;
};

export const SSOButton: React.FC<SSOButtonProps> = ({
  onClick,
  icon,
  text,
  disabled,
}) => (
  <Button variant="secondary" fullWidth onClick={onClick} disabled={disabled}>
    {icon}
    {text}
  </Button>
);

export default SSOButton;
