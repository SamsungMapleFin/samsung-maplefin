@ minimal ARM EABI _start for glibc 2.5 (no crt1.o available)
	.text
	.globl _start
	.type _start,%function
_start:
	mov fp, #0
	mov lr, #0
	mov a4, a1          @ rtld_fini
	ldr a2, [sp], #4    @ argc
	mov a3, sp          @ argv
	push {a3}           @ stack_end
	push {a1}           @ rtld_fini
	ldr ip, =0
	push {ip}           @ fini
	mov a4, #0          @ init
	ldr a1, =main
	bl __libc_start_main
	bl abort
