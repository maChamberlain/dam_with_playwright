import { Button, Menu, MenuItem, MenuTrigger, Popover } from 'react-aria-components'
import type { Account } from './api.ts'

type Props = {
  account: Account
  onAccounts: () => void
  onPassword: () => void
  onSignOut: () => void
}

/** Who is signed in, with what they can do about their account behind it. */
function AccountMenu({ account, onAccounts, onPassword, onSignOut }: Props) {
  const label = `Account of ${account.name}`
  return (
    <MenuTrigger>
      <Button aria-label={label} className="account">
        {account.name}
      </Button>
      <Popover placement="bottom end" className="menu">
        <Menu aria-label={label}>
          {account.role === 'owner' && <MenuItem onAction={onAccounts}>Accounts</MenuItem>}
          <MenuItem onAction={onPassword}>My password</MenuItem>
          <MenuItem onAction={onSignOut}>Sign out</MenuItem>
        </Menu>
      </Popover>
    </MenuTrigger>
  )
}

export default AccountMenu
