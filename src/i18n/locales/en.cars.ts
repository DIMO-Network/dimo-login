/**
 * The English copy of the screens that connect a car to a node and delete one.
 * They load on demand and their copy with them (../cars.ts), which keeps it out
 * of the first screen's JavaScript. A text that another screen shows too is in
 * en.ts. The other languages have both in their one file.
 */
const enCars = {
  // Sending a car's data to a node (/connect-node)
  'connect_node.consent':
    'Send your car’s data to <b>{{host}}</b>. The company that runs it will receive your car’s location, trips and readings from now on, and can keep them. DIMO keeps sending until you stop it. Stop any time under Connected nodes.',
  'connect_node.public':
    '<b>This is public.</b> DIMO’s directory will show that this car uses {{host}}, and keeps that in its history after you stop.',
  'connect_node.choose': 'Choose a car',
  'connect_node.none': 'There are no cars in this account.',
  'connect_node.sending_here': 'Sends its data here already',
  'connect_node.sends_to': 'Sends its data to {{host}}',
  'connect_node.moves': 'This car stops sending its data to {{host}}.',
  'connect_node.action': 'Start sending',
  'connect_node.connecting': 'Connecting…',
  'connect_node.keep_open': 'Keep this window open. This can take a minute.',
  'connect_node.done.title': 'Connected',
  'connect_node.done.body':
    '{{vehicle}} sends its data to {{host}} from now on. Stop any time under Connected nodes.',
  'connect_node.another': 'Connect another car',
  'connect_node.link.title': 'This link isn’t valid',
  'connect_node.link.body':
    'It may have been replaced. Ask the company that gave it to you for a new one.',
  'connect_node.load_error': 'Couldn’t load your cars and nodes',
  'connect_node.signed_out': 'Your sign-in has ended',
  'connect_node.sign_in_again': 'Sign in again',
  'connect_node.error.sign_in_again':
    'DIMO’s relay wants a sign-in from the last hour before it connects a car. Sign in again; your choice is kept.',
  'connect_node.signed_in_again':
    'You’re signed in again. Look at this once more, then press “Start sending”.',
  'connect_node.error.title': 'Couldn’t connect the car',
  'connect_node.error.bad_link':
    'This link doesn’t work any more. Ask the company that gave it to you for a new one.',
  'connect_node.error.not_owner': 'This car belongs to another account now.',
  'connect_node.error.node_full': 'This node can’t take more cars right now.',
  'connect_node.error.account': 'This doesn’t work with your account yet.',
  'connect_node.error.unconfirmed.title': 'The last step isn’t confirmed',
  'connect_node.error.unconfirmed.body':
    'Try again to finish it, or stop it under Connected nodes.',
  'connect_node.done.soon':
    '{{vehicle}} is connected to {{host}}. DIMO starts sending within a minute. Stop any time under Connected nodes.',
  'connect_node.now.sending': 'The car sends its data to {{host}}.',
  'connect_node.now.not_sending': 'Nothing is sent.',
  'connect_node.now.public': 'The car’s public record names {{host}}.',
  'connect_node.now.not_public': 'The car’s public record names no node.',
  'connect_node.unchecked.sending':
    'We couldn’t check whether the car sends its data. Look under Connected nodes before you try again.',
  'connect_node.unchecked.public': 'We couldn’t check the car’s public record.',
  'connect_node.error.too_often':
    'That was too many changes in a short time. Wait a minute, then try again.',
  'connect_node.error.no_grant':
    'DIMO’s relay can’t see your permission yet. Try again in a few minutes.',
  'connect_node.error.relay_unavailable':
    'DIMO’s relay can’t check this right now. Try again in a minute.',
  'connect_node.error.changed':
    'The car’s connection has changed since this page was opened. Look at it again, then try again.',
  'connect_node.error.stopped':
    'It was stopped in the meantime, in another tab or on another device.',
  'connect_node.error.other_account':
    'This car is already connected from another account or tool of yours. Stop it there, or remove it under Connected nodes.',
  'connect_node.error.busy':
    'Another tab is connecting or stopping this car. Finish there or close it, then try again.',
  'connect_node.error.unsupported':
    'This browser is too old to connect a car safely. Update it, or use another one.',
  'connected_nodes.empty': 'None of your cars sends its data to a node.',
  'connected_nodes.sending': 'Sending',
  'connected_nodes.starting': 'Starting',
  'connected_nodes.soon': 'Connected. DIMO starts sending within a minute.',
  'connected_nodes.not_sending': 'Not sending',
  'connected_nodes.last_sent': 'Last sent {{date}}',
  'connected_nodes.never_sent': 'Nothing sent yet',
  'connected_nodes.unfinished': 'Connecting wasn’t finished. Nothing is sent.',
  'connected_nodes.elsewhere':
    'Nothing is sent. The car’s public record names {{host}} instead.',
  'connected_nodes.owner_changed': 'The car has a new owner.',
  'connected_nodes.no_grant': 'DIMO no longer has your permission to send.',
  'connected_nodes.node_gone': 'The node is gone.',
  'connected_nodes.vehicle_deleted': 'The car was deleted.',
  'connected_nodes.still_public':
    'Nothing is sent. The car’s public record still names {{host}}.',
  'connected_nodes.something_left':
    'Nothing is sent, and the car’s public record names no node. Your permission for DIMO to send may still be there.',
  'connected_nodes.unknown_node': 'a node that’s gone',
  'connected_nodes.stop': 'Stop sending',
  'connected_nodes.stop_label': 'Stop sending the data of {{vehicle}}',
  'connected_nodes.remove': 'Remove',
  'connected_nodes.remove_label': 'Remove what’s left for {{vehicle}}',
  'connected_nodes.confirm.title': 'Stop sending the data of {{vehicle}}?',
  'connected_nodes.confirm.body':
    'New data stops within a minute. Data already sent stays with {{host}} until you choose “{{action}}” on this page. Deleting the car in the DIMO app doesn’t erase it there.',
  'connected_nodes.confirm.keep': 'Keep sending',
  'connected_nodes.stopped.title': 'Sending stopped',
  'connected_nodes.stopped.body': '{{host}} gets no new data from {{vehicle}}.',
  'connected_nodes.left.title': 'Sending stopped, but something is left',
  'connected_nodes.left.body': 'These couldn’t be removed for {{vehicle}}. Try again.',
  'connected_nodes.left.link': 'DIMO’s record of the connection',
  'connected_nodes.left.address': 'The car’s public record, which names {{host}}',
  'connected_nodes.left.grant': 'Your permission for DIMO to send',
  'connected_nodes.failed.title': 'Couldn’t stop sending',
  'connected_nodes.failed.body':
    'The data of {{vehicle}} still goes to {{host}}. Check your connection and try again.',
  'connected_nodes.removing': 'Removing what’s left…',
  'connected_nodes.unchecked.title': 'We couldn’t check whether sending stopped',
  'connected_nodes.unchecked.body': 'DIMO’s relay didn’t answer. Try again in a minute.',
  'connected_nodes.unchecked.records':
    'We couldn’t check the public records of all your cars. Open this page again later.',
  'connected_nodes.sent_before': 'What was sent to {{host}} may still be there.',
  'connected_nodes.find': 'Look for cars connected in another browser',
  'connected_nodes.find.none': 'No other car of yours has sent data to a node.',
  // Erasing what nodes received from a car (Connected nodes)
  'erase_sent.action': 'Erase sent data',
  'erase_sent.title': 'Erase the sent data of {{vehicle}}',
  'erase_sent.goes':
    'Every node this car sent to through DIMO erases what it received, within days. From now on nobody can read it there, you included. Apps you let read it there lose that access, and sending stops.',
  'erase_sent.stays':
    'The car and its data stay in the DIMO app. What DIMO itself has of this car, there and in its APIs, isn’t touched, and apps you shared it with there keep their access. What somebody already copied from a node isn’t erased, and DIMO’s directory keeps showing which nodes the car used.',
  'erase_sent.note':
    'This can’t be undone. If you connect the car again later, it starts empty.',
  'erase_sent.confirm.title': 'Erase the sent data of {{vehicle}}?',
  'erase_sent.confirm.body':
    'Every node this car sent to erases what it received. The car and the data that DIMO itself has of it stay in the DIMO app. This can’t be undone.',
  'erase_sent.confirm.keep': 'Keep the data',
  'erase_sent.erasing': 'Erasing…',
  'erase_sent.done.title': 'The sent data is being erased',
  'erase_sent.done.body':
    'Nobody can read what nodes received from this car any more, and they erase it within days. The car and the data that DIMO itself has of it stay in the DIMO app, and apps you shared it with there keep their access. If you connect it again, it starts empty.',
  'erase_sent.already.title': 'Already erased',
  'erase_sent.already.body':
    'Nobody can read what nodes received from this car any more.',
  'erase_sent.already.kept':
    'It was deleted before, or just now in another tab. If its history was kept then, that can’t be changed any more.',
  'erase_sent.ended.title': 'This can’t be erased here',
  'erase_sent.ended.body':
    'The car is connected from another account or tool, or it was sold. Nothing was erased.',
  'erase_sent.incomplete.title': 'Erasing isn’t confirmed yet',
  'erase_sent.incomplete.body':
    'It was sent but not confirmed, so the data may already be going. Try again to finish it.',
  'erase_sent.stale.body': 'This request didn’t apply. Start again to check the car.',
  'erase_sent.clock.body':
    'Nothing was erased. Try again. If this keeps happening, check that your device’s date and time are set automatically.',
  'erase_sent.error.title': 'Couldn’t erase the data',
  'erase_sent.error.body': 'Nothing was erased. Check your connection and try again.',
  'erase_sent.cancelled': 'Cancelled. Nothing was erased.',
  // Deleting a car on the org host
  'car_delete.title': 'Delete {{vehicle}}',
  'car_delete.choose': 'Choose what happens to its data.',
  'car_delete.soft.title': 'Keep history for apps I shared with',
  'car_delete.soft.body':
    'Apps you shared this vehicle with keep its data up to the deletion. Their live access stops.',
  'car_delete.hard.title': 'Delete everything',
  'car_delete.hard.body':
    'Every app, and you, lose all access to this vehicle’s data from your ownership, and the stored data is erased. If the vehicle is also in the DIMO app, the data DIMO has of it there isn’t touched, and apps you shared it with there keep their access.',
  'car_delete.note':
    'Data from before you owned this vehicle isn’t affected. Deleting can’t be undone, and keeping history can’t be changed to deleting everything later.',
  'car_delete.prior_eras':
    'Data from your earlier ownership periods of this vehicle (for example, before a key change or before you bought it back) won’t be erased.',
  'car_delete.prior_eras_unknown':
    'We couldn’t check for data from your earlier ownership periods of this vehicle (for example, before a key change or before you bought it back). Any there is won’t be erased.',
  'car_delete.checking': 'Checking…',
  'car_delete.check_error': 'Couldn’t check this vehicle',
  'car_delete.confirm.title': 'Delete {{vehicle}}?',
  'car_delete.confirm.body': 'You chose “{{choice}}”. This can’t be undone.',
  'car_delete.confirm.keep': 'Keep vehicle',
  'car_delete.deleting': 'Deleting…',
  'car_delete.done.title': 'Vehicle deleted',
  'car_delete.done.soft':
    'Apps you shared it with keep its history up to now. Their live access has stopped.',
  'car_delete.done.hard':
    'No one can reach its data from your ownership, and the stored data will be erased. If the vehicle is also in the DIMO app, the data DIMO has of it there isn’t touched, and apps you shared it with there keep their access.',
  'car_delete.done_action': 'Done',
  'car_delete.already.title': 'This vehicle was already deleted',
  'car_delete.already.soft':
    'It was deleted with its history kept for apps you shared it with.',
  'car_delete.already.hard':
    'Everything from your ownership was deleted. If the vehicle is also in the DIMO app, the data DIMO has of it there isn’t touched, and apps you shared it with there keep their access.',
  'car_delete.not_controlled.title': 'This vehicle can’t be deleted here',
  'car_delete.not_controlled.body':
    'It isn’t yours any more: it was sold or transferred.',
  'car_delete.incomplete.title': 'The deletion isn’t confirmed yet',
  'car_delete.incomplete.body':
    'It was sent but not confirmed, so the vehicle may already be deleted. Try again to finish it.',
  'car_delete.stale.title': 'The vehicle changed while it was being deleted',
  'car_delete.stale.body':
    'This deletion didn’t apply. Continue to check the vehicle again.',
  'car_delete.clock.title': 'Couldn’t match the time with the server',
  'car_delete.clock.body':
    'Nothing was deleted. Try again. If this keeps happening, check that your device’s date and time are set automatically.',
  'car_delete.error.title': 'Couldn’t delete the vehicle',
  'car_delete.error.body': 'Nothing was deleted. Check your connection and try again.',
  'car_delete.not_now': 'Not now',
  'car_delete.custody_missing.title': 'This vehicle’s key isn’t in your account',
  'car_delete.custody_missing.body':
    'It may have been sold, or its key moved to another account. Nothing was deleted.',
  'car_delete.unknown.title': 'Couldn’t find this vehicle in your account',
  'car_delete.unknown.body': 'Nothing was deleted.',
  'car_delete.cancelled': 'Cancelled. Nothing was deleted.',
} as const;

export default enCars;
