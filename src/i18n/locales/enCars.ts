/**
 * English copy of the v2 car changes (moving, selling and receiving a car),
 * kept out of en.ts so it loads with the car screens and never on the first
 * screen (its gzip budget, vite.config.mts): carCopy.ts adds it to the English
 * table when a car screen loads. Its keys are TranslationKeys like en's
 * (types.ts), and every other locale has them in its own table, which loads
 * whole when the language is chosen.
 */
const enCars = {
  // Shared by the car change screens
  'cars.active': 'Active',
  'cars.receive': 'Receive a vehicle',
  'cars.done': 'Done',
  'cars.copy_code': 'Copy code',
  'cars.copied': 'Copied',
  'cars.copy_failed': 'Couldn’t copy. Select the code and copy it.',
  'cars.not_now': 'Not now',
  'cars.ended.not_controlled':
    'It isn’t yours any more: it was sold, moved or transferred.',
  'cars.ended.deleted': 'It was deleted.',
  'cars.ended.custody_missing':
    'Its key isn’t in your account. It may have been sold, or its key moved to another account.',
  'cars.ended.unknown': 'It isn’t in your account.',
  // Moving a car to another account of the person's
  'car_move.action': 'Move to another account of mine',
  'car_move.title': 'Move {{vehicle}}',
  'car_move.sign_in': 'Sign in to the account it moves to. You stay signed in here.',
  'car_move.email': 'Email of your other account',
  'car_move.send_code': 'Send code',
  'car_move.sending': 'Sending…',
  'car_move.code_sent': 'We emailed a 6-digit code to {{email}}.',
  'car_move.sign_in_action': 'Sign in',
  'car_move.signing_in': 'Signing in…',
  'car_move.same_account.title': 'That’s the account you’re signed in to',
  'car_move.same_account.body':
    'Sign in to your other account to move the vehicle there.',
  'car_move.this_account.title': 'Couldn’t check the account you’re signed in to',
  'car_move.cannot_take.title': 'That account can’t take this vehicle',
  'car_move.moved_elsewhere.title': 'That’s not the account the vehicle moved to',
  'car_move.moved_elsewhere.body':
    'Sign in to the account it moved to, to finish carrying over app access.',
  'car_move.sign_in_error.title': 'Couldn’t sign in to that account',
  'car_move.code_invalid': 'That code didn’t work. Check it, or send a new one.',
  'car_move.no_account': 'No account uses this email.',
  'car_move.unavailable': 'That account can’t take vehicles here yet.',
  'car_move.send_error':
    'The code couldn’t be sent. Check your connection and try again.',
  'car_move.signed_out': 'Your sign-in to the other account ended. Sign in to it again.',
  'car_move.to': 'Moves to',
  'car_move.no_data':
    'No data moves. The vehicle and its whole history stay readable from your other account.',
  'car_move.shares_heading': 'Shares that carry over',
  'car_move.shares_body':
    'Each is shared again from your other account, so apps keep their access.',
  'car_move.shares_none': 'This vehicle isn’t shared with anyone.',
  'car_move.shares_error': 'Couldn’t load its shares',
  'car_move.move_action': 'Move vehicle',
  'car_move.confirm.title': 'Move {{vehicle}} to {{email}}?',
  'car_move.confirm.body': 'This account loses the vehicle. Apps keep their access.',
  'car_move.confirm.keep': 'Keep it here',
  'car_move.moving': 'Moving…',
  'car_move.done.title': 'Vehicle moved',
  'car_move.done.body': 'It’s in {{email}} now, with its whole history.',
  'car_move.ended.title': 'This vehicle can’t be moved here',
  'car_move.refused.title': 'The move didn’t apply',
  'car_move.refused.body':
    'The server refused the move, so the vehicle is still in this account. Try again.',
  'car_move.clock.title': 'Couldn’t match the time with the server',
  'car_move.clock.body':
    'Nothing was moved. Try again. If this keeps happening, check that your device’s date and time are set automatically.',
  'car_move.error.title': 'The move isn’t finished',
  'car_move.error.body':
    'It may have stopped partway. Try again to finish it: nothing is done twice.',
  'car_move.cancelled': 'Cancelled. Nothing was moved.',
  'car_move.leave.title': 'Leave before the move is finished?',
  'car_move.leave.body':
    'Some apps won’t be able to use this vehicle until you finish moving it. You can finish later from this vehicle in your list.',
  'car_move.leave.confirm': 'Leave anyway',
  'car_move.leave.stay': 'Stay',
  'car_move.finish_action': 'Finish moving',
  'car_move.finish_title': 'Finish moving {{vehicle}}',
  'car_move.finish_sign_in':
    'Sign in to the account it moved to. You stay signed in here.',
  'car_move.incomplete.title':
    'The vehicle moved, but some app access wasn’t carried over yet',
  'car_move.incomplete.body':
    'Apps whose access isn’t carried over yet can’t read the vehicle until you finish.',
  'car_move.finish': 'Finish',
  'car_move.dropped.title': 'These apps lost access',
  'car_move.dropped.body':
    'Their access couldn’t be carried over to the other account. If they still need it, share the vehicle with them again from that account.',
  'car_move.started.clock.body':
    'The move may or may not have gone through. Try again. If this keeps happening, check that your device’s date and time are set automatically.',
  'car_move.started.cancelled':
    'Cancelled. The move may not be finished: try again to finish it.',
  // Selling a car, or transferring it to someone else
  'car_sell.action': 'Sell or transfer to someone else',
  'car_sell.title': 'Sell {{vehicle}}',
  'car_sell.code_heading': 'Transfer code',
  'car_sell.code_body':
    'Give this code to the new owner. They paste it under Receive a vehicle in their own account.',
  'car_sell.code_error': 'Couldn’t start the sale',
  'car_sell.accept_label': 'The new owner’s acceptance code',
  'car_sell.accept_hint': 'They see it after pasting your transfer code.',
  'car_sell.accept_invalid':
    'This isn’t an acceptance code. Check it and paste it again.',
  'car_sell.accept_wrong_car': 'This acceptance code is for another vehicle.',
  'car_sell.choice': 'Let the new owner delete your data from before the sale?',
  'car_sell.keep.title': 'No, keep my data',
  'car_sell.keep.body':
    'Your data from before the sale stays. If the new owner deletes the vehicle, only their own data is deleted.',
  'car_sell.erasable.title': 'Yes, they can delete it',
  'car_sell.erasable.body':
    'If the new owner deletes the vehicle and everything in it, your data from before the sale is deleted too.',
  'car_sell.summary_note':
    'The new owner will see a summary of this vehicle, never your trips or locations.',
  'car_sell.sell_action': 'Sell vehicle',
  'car_sell.confirm.title': 'Sell {{vehicle}}?',
  'car_sell.confirm.body':
    'You chose “{{choice}}”. The vehicle becomes the new owner’s. This can’t be undone.',
  'car_sell.confirm.buyer': 'New owner’s account: {{account}}',
  'car_sell.confirm.keep': 'Keep vehicle',
  'car_sell.selling': 'Selling…',
  'car_sell.done.title': 'Vehicle sold',
  'car_sell.done.keep':
    'It’s the new owner’s now. Your data from before the sale stays yours.',
  'car_sell.done.erasable':
    'It’s the new owner’s now. They can delete your data from before the sale.',
  'car_sell.done.earlier':
    'This sale had already gone through with your earlier choice: “{{choice}}”.',
  'car_sell.ended.title': 'This vehicle can’t be sold here',
  'car_sell.acceptance_invalid.title': 'The acceptance code doesn’t match this sale',
  'car_sell.acceptance_invalid.body': 'Ask the new owner for a new code.',
  'car_sell.self.title': 'That acceptance code is your own',
  'car_sell.self.body': 'The new owner pastes your transfer code in their own account.',
  'car_sell.buyer_unavailable.title': 'The new owner’s account isn’t available',
  'car_sell.buyer_unavailable.body':
    'It was deleted, or it can’t take a vehicle. Ask the new owner for an acceptance code from an active account.',
  'car_sell.refused.title': 'The sale was refused',
  'car_sell.refused.body': 'The vehicle is still yours. Try again.',
  'car_sell.grant_kept.body':
    'Nothing changed, but the new owner’s summary access couldn’t be withdrawn. Start again to withdraw it.',
  'car_sell.start_again': 'Start again',
  'car_sell.clock.title': 'Couldn’t match the time with the server',
  'car_sell.clock.body':
    'Nothing changed. Try again. If this keeps happening, check that your device’s date and time are set automatically.',
  'car_sell.error.title': 'The sale isn’t confirmed yet',
  'car_sell.error.body':
    'It may have gone through. Try again to finish it: nothing is done twice.',
  'car_sell.cancelled': 'Cancelled. Nothing changed.',
  'car_sell.resume':
    'A sale of this vehicle may have gone through. Paste the same acceptance code to finish it.',
  'car_sell.locked.why': 'Your choice is kept because this sale may have gone through.',
  'car_sell.locked.grant_kept.body':
    'It may or may not have gone through, and the new owner’s summary access couldn’t be withdrawn. Try again to finish it: nothing is done twice.',
  'car_sell.locked.clock.body':
    'The sale may or may not have gone through. Try again. If this keeps happening, check that your device’s date and time are set automatically.',
  'car_sell.locked.cancelled':
    'Cancelled. The sale may or may not have gone through: try again to finish it.',
  // Receiving a car someone sells or transfers to the person
  'car_receive.title': 'Receive a vehicle',
  'car_receive.paste_label': 'Transfer code',
  'car_receive.paste_hint': 'The seller sees it when they sell the vehicle.',
  'car_receive.code_invalid': 'This isn’t a transfer code. Check it and paste it again.',
  'car_receive.checking': 'Checking…',
  'car_receive.code_heading': 'Your acceptance code',
  'car_receive.code_body':
    'Give this code to the seller. The vehicle arrives once they finish the sale.',
  'car_receive.vehicle': 'Vehicle: {{car}}',
  'car_receive.account': 'Your account: {{account}}',
  'car_receive.waiting': 'Waiting for the seller…',
  'car_receive.leave_note':
    'You can close this. The vehicle shows as Incoming until the seller finishes.',
  'car_receive.done.title': 'Vehicle received',
  'car_receive.done.body': 'It’s in your vehicles now.',
  'car_receive.stale.title': 'This transfer code is out of date',
  'car_receive.stale.body': 'Ask the seller for a new one.',
  'car_receive.self.title': 'This vehicle is already yours',
  'car_receive.unknown.title': 'Couldn’t find this vehicle',
  'car_receive.unknown.body': 'Check the code, or ask the seller for a new one.',
  'car_receive.deleted.title': 'The seller deleted this vehicle',
  'car_receive.deleted.body': 'It won’t arrive here.',
  'car_receive.not_controlled.title': 'This vehicle went to someone else',
  'car_receive.not_controlled.body':
    'The seller sold it to another account. It won’t arrive here.',
  'car_receive.error.title': 'Couldn’t accept the vehicle',
  'car_receive.error.body': 'Check your connection and try again.',
  'car_receive.cancelled': 'Cancelled. Nothing changed.',
  'car_receive.paused': 'Checking stopped. Check again when you’re ready.',
  'car_receive.check_again': 'Check again',
} as const;

export default enCars;
