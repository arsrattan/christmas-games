import { cleanHeroId } from '../../shared/heroes.js'

/** Socket handlers for one Face-Off room on its namespace (standalone server or party hub). */
export function wire(nsp, room) {
  nsp.on('connection', socket => {
    socket.on('hello', async (msg, ack) => {
      try {
        const { role } = msg || {}
        if (role === 'host') room.addDisplay(socket)
        else if (role === 'gm') room.addGM(socket)
        else if (role === 'player') {
          const { code, playerId, name } = msg
          if (String(code || '').trim().toUpperCase() !== room.code) return ack?.({ error: 'Wrong room code: ask the host!' })
          if (!playerId || !String(name || '').trim()) return ack?.({ error: 'Name required' })
          const clean = String(name).trim().replace(/\s+/g, ' ').slice(0, 20)
          // heroId: optional; absent = keep this phone's card, null = no card
          const heroId = 'heroId' in msg ? cleanHeroId(msg.heroId) : undefined
          if ('heroId' in msg && heroId === undefined) return ack?.({ error: "That character isn't in tonight's deck" })
          const err = room.checkJoin(String(playerId), clean, heroId)
          if (err) return ack?.({ error: err })
          room.addPlayer(socket, { playerId: String(playerId), name: clean, heroId })
        } else return ack?.({ error: 'Unknown role' })
        ack?.({ ok: true, code: room.code })
        room.sync()
      } catch (e) {
        console.error('hello error', e)
        ack?.({ error: 'Server error' })
      }
    })

    socket.on('action', (msg, ack) => {
      Promise.resolve()
        .then(() => room.handleAction(socket, msg || {}, ack))
        .catch(e => {
          console.error('action error', msg?.type, e)
          ack?.({ error: 'Server error' })
        })
    })

    socket.on('disconnect', () => room.dropSocket(socket))
  })
}
