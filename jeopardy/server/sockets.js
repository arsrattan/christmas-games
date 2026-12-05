import { cleanHeroId, heroLabel } from '../../shared/heroes.js'

/** Socket.IO handlers for one room on its namespace (standalone: io.of('/jeopardy'); the party hub: same). */
export function wire(nsp, room) {
  nsp.on('connection', socket => {
    socket.on('hello', (msg, ack) => {
      try {
        const { role } = msg || {}
        if (role === 'host') room.addDisplay(socket)
        else if (role === 'gm') room.addGM(socket)
        else if (role === 'player') {
          const { code, playerId, name } = msg
          if (String(code || '').trim().toUpperCase() !== room.code) return ack?.({ error: 'Wrong room code — ask the host!' })
          if (!playerId || !String(name || '').trim()) return ack?.({ error: 'Name required' })
          const clean = String(name).trim().replace(/\s+/g, ' ').slice(0, 20)
          if (room.nameTaken(clean, playerId)) return ack?.({ error: 'That name is already taken — pick another!' })
          // Only touch the stored hero when the phone sent the key (old phones re-hello without it).
          const hero = {}
          if (Object.hasOwn(msg, 'heroId')) {
            const heroId = cleanHeroId(msg.heroId)
            if (heroId === undefined) return ack?.({ error: "That character isn't in tonight's deck" })
            const holder = room.heroHolder(heroId, String(playerId))
            if (holder) return ack?.({ error: `${heroLabel(heroId)} is already taken by ${holder.name}` })
            hero.heroId = heroId
          }
          room.addPlayer(socket, { playerId: String(playerId), name: clean, ...hero })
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
