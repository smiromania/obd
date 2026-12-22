import os, pty, select, socket, sys, tty

car, port = pty.openpty()
tty.setraw(port)
print(os.ttyname(port), flush=True)
link = socket.create_connection(("127.0.0.1", int(sys.argv[1])))
while True:
    ready, _, _ = select.select([car, link], [], [])
    if link in ready:
        data = link.recv(4096)
        if not data:
            break
        os.write(car, data)
    if car in ready:
        link.sendall(os.read(car, 4096))
